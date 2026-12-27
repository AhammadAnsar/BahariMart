import crypto from 'node:crypto';
import type { CommerceStore } from '../db/store';
import { decryptSecret } from '../security/crypto';
import { safeOutboundFetch } from '../security/ssrf';

export interface WebhookDispatchSummary {
  attempted: number;
  succeeded: number;
  failed: number;
}

/**
 * Signs a serialized webhook payload with HMAC-SHA256 using the endpoint's secret.
 */
export function signWebhookPayload(bodyText: string, secret: string): string {
  return `sha256=${crypto.createHmac('sha256', secret).update(bodyText, 'utf8').digest('hex')}`;
}

function resolveRealWebhookSigningKey(store: CommerceStore, webhookId: string): string | null {
  const enc = store.sql.getWebhookSecretEncrypted(webhookId);
  if (enc) {
    try {
      const decrypted = decryptSecret(enc);
      if (decrypted) return decrypted;
    } catch {
      return null;
    }
  }
  const globalSecret = process.env.WEBHOOK_SIGNING_SECRET?.trim();
  return globalSecret && globalSecret.length >= 16 ? globalSecret : null;
}

/**
 * Delivers a single signed webhook event with DNS-resolved SSRF protection and
 * `redirect: 'error'` (never falls back to masked `secretPreview` — fixes HIGH-07).
 */
export async function deliverSignedWebhook(
  store: CommerceStore,
  webhookId: string,
  targetUrl: string,
  eventName: string,
  data: Record<string, unknown>
): Promise<{ ok: boolean; statusLabel: string }> {
  const nowIso = new Date().toISOString();
  const signingKey = resolveRealWebhookSigningKey(store, webhookId);
  if (!signingKey) {
    return { ok: false, statusLabel: 'BLOCKED_MISSING_SIGNING_SECRET' };
  }

  const bodyText = JSON.stringify({
    event: eventName,
    source: 'BahariMart',
    timestamp: nowIso,
    data,
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-BahariMart-Event': eventName,
    'X-BahariMart-Timestamp': nowIso,
    'X-BahariMart-Signature': signWebhookPayload(bodyText, signingKey),
  };

  try {
    const upstream = await safeOutboundFetch(
      targetUrl,
      {
        method: 'POST',
        headers,
        body: bodyText,
      },
      { timeoutMs: 5000 }
    );
    return {
      ok: upstream.ok,
      statusLabel: upstream.ok ? `HTTP ${upstream.status} OK` : `HTTP ${upstream.status}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('blocked') || msg.toLowerCase().includes('private') || msg.toLowerCase().includes('https')) {
      return { ok: false, statusLabel: 'BLOCKED_UNSAFE_URL' };
    }
    return { ok: false, statusLabel: 'NETWORK_TIMEOUT_OR_UNREACHABLE' };
  }
}

/**
 * Dispatches an outbound webhook event to all active registered endpoints subscribed
 * to `eventName`, enforcing DNS-resolved SSRF protection and real HMAC-SHA256 signing.
 */
export async function dispatchEventWebhooks(
  store: CommerceStore,
  eventName: string,
  data: Record<string, unknown>
): Promise<WebhookDispatchSummary> {
  const db = store.snapshot();
  const targets = db.webhooks.filter(
    (wh) => wh.active && Array.isArray(wh.events) && wh.events.includes(eventName)
  );
  if (targets.length === 0) {
    return { attempted: 0, succeeded: 0, failed: 0 };
  }

  let succeeded = 0;
  let failed = 0;

  await Promise.all(
    targets.map(async (wh) => {
      const outcome = await deliverSignedWebhook(store, wh.id, wh.url, eventName, data);
      if (outcome.ok) succeeded += 1;
      else failed += 1;

      store.mutate((draft) => {
        const item = draft.webhooks.find((w) => w.id === wh.id);
        if (item) {
          item.lastDeliveredAt = new Date().toISOString();
          item.lastDeliveryStatus = outcome.statusLabel;
        }
      });
    })
  );

  return { attempted: targets.length, succeeded, failed };
}
