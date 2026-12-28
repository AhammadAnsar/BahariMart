import crypto from 'node:crypto';
import type { CommerceStore } from '../db/store';
import type { OutboxEventRow } from '../db/sqlDatabase';
import { safeOutboundFetch, readBoundedResponseText } from '../security/ssrf';
import { decryptSecret, isEncryptedSecret } from '../security/crypto';

export type OutboxTopicHandler = (event: OutboxEventRow, payload: Record<string, unknown>) => Promise<void>;

/**
 * Transactional Outbox Worker Service (D07 / B01):
 * Claims pending/retryable outbox rows via SQLite lease lock, executes registered handlers
 * (webhooks, email/SMS notifications, search reindexing), marks COMPLETED on success, or
 * reschedules with exponential backoff + jitter -> DEAD_LETTER once max_attempts is reached.
 */
export class OutboxWorkerService {
  private readonly workerId: string;
  private readonly handlers = new Map<string, OutboxTopicHandler>();

  constructor(private readonly store: CommerceStore, workerId?: string) {
    this.workerId = workerId || `worker-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
    this.registerDefaultHandlers();
  }

  public registerHandler(topic: string, handler: OutboxTopicHandler): void {
    this.handlers.set(topic, handler);
  }

  private registerDefaultHandlers(): void {
    this.registerHandler('order.created', async (_event, payload) => {
      await this.dispatchMatchingWebhooks('order.created', payload);
    });

    this.registerHandler('order.status_updated', async (_event, payload) => {
      await this.dispatchMatchingWebhooks('order.status_updated', payload);
    });

    this.registerHandler('newsletter.campaign.dispatch', async (_event, payload) => {
      const emailWebhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
      if (!emailWebhookUrl) {
        throw new Error('EMAIL_WEBHOOK_URL is not configured for newsletter dispatch');
      }
      const res = await safeOutboundFetch(
        emailWebhookUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        { timeoutMs: 8000, maxResponseBytes: 256 * 1024 }
      );
      if (!res.ok) {
        const body = await readBoundedResponseText(res, 1024).catch(() => '');
        throw new Error(`Email webhook responded HTTP ${res.status}: ${body.slice(0, 120)}`);
      }
    });
  }

  private async dispatchMatchingWebhooks(
    eventName: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    const db = this.store.snapshot();
    const hooks = (db.webhooks || []).filter(
      (w) => w.active && w.events.includes(eventName)
    );
    if (hooks.length === 0) return;

    const bodyStr = JSON.stringify({ event: eventName, timestamp: new Date().toISOString(), data: payload });
    for (const hook of hooks) {
      const enc = this.store.sql.getWebhookSecretEncrypted(hook.id);
      const rawSecret = enc
        ? isEncryptedSecret(enc)
          ? decryptSecret(enc)
          : enc
        : '';
      const signature = rawSecret
        ? crypto.createHmac('sha256', rawSecret).update(bodyStr).digest('hex')
        : '';
      const res = await safeOutboundFetch(
        hook.url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-BahariMart-Event': eventName,
            ...(signature ? { 'X-BahariMart-Signature': `sha256=${signature}` } : {}),
          },
          body: bodyStr,
        },
        { timeoutMs: 6000, maxResponseBytes: 128 * 1024 }
      );
      if (!res.ok) {
        throw new Error(`Webhook ${hook.id} failed with HTTP ${res.status}`);
      }
    }
  }

  public async processNextBatch(limit = 10, leaseSeconds = 120): Promise<{
    claimed: number;
    completed: number;
    failed: number;
    deadLettered: number;
  }> {
    const events = this.store.sql.claimOutboxEventsWithLease(this.workerId, limit, leaseSeconds);
    let completed = 0;
    let failed = 0;
    let deadLettered = 0;

    for (const ev of events) {
      const handler = this.handlers.get(ev.topic);
      try {
        if (!handler) {
          throw new Error(`No outbox handler registered for topic "${ev.topic}"`);
        }
        const payload = JSON.parse(ev.payloadJson || '{}') as Record<string, unknown>;
        await handler(ev, payload);
        this.store.sql.completeOutboxEvent(ev.id);
        completed += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Outbox handler error';
        const nextStatus = this.store.sql.failOutboxEventWithBackoff(
          ev.id,
          msg,
          ev.attempts,
          ev.maxAttempts
        );
        if (nextStatus === 'DEAD_LETTER') {
          deadLettered += 1;
        } else {
          failed += 1;
        }
      }
    }

    return { claimed: events.length, completed, failed, deadLettered };
  }
}
