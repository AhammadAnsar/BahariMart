import pino from 'pino';

export const securityLogger = pino({
  name: 'baharimart',
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'passcode',
      'newPassword',
      'apiKey',
      'secretKey',
      'webhookSecretToken',
      'storePasswd',
      'appSecret',
      'privateKey',
      'otp',
      'totpCode',
      '*.password',
      '*.passcode',
      '*.apiKey',
      '*.secretKey',
    ],
    censor: '[REDACTED]',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export interface StructuredAuditEvent {
  actorId?: string;
  actorName?: string;
  actorRole: string;
  action: string;
  resource: string;
  resourceId?: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
  ip?: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

export function resolveAuditLogLevel(
  outcome: StructuredAuditEvent['outcome'],
  nodeEnv: string | undefined = process.env.NODE_ENV
): 'info' | 'warn' {
  if (outcome === 'SUCCESS') return 'info';
  return nodeEnv === 'production' ? 'warn' : 'info';
}

export function emitStructuredAuditLog(event: StructuredAuditEvent): void {
  const level = resolveAuditLogLevel(event.outcome);
  securityLogger[level](
    {
      audit: true,
      actorId: event.actorId,
      actorName: event.actorName || event.actorId || 'system',
      actorRole: event.actorRole,
      action: event.action,
      resource: event.resource,
      resourceId: event.resourceId,
      outcome: event.outcome,
      ip: event.ip,
      metadata: event.metadata,
    },
    event.summary
  );
}
