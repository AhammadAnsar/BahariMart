import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Request, Response, NextFunction } from 'express';

function isRateLimitBypassedForUnitTest(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.DISABLE_RATE_LIMIT_FOR_TEST === '1';
}

function makeLimiter(options: {
  windowMs: number;
  limit: number;
  message: string;
  keyPrefix: string;
}) {
  const limiter = rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req: Request) => {
      const ip = ipKeyGenerator(req.ip || req.socket.remoteAddress || '0.0.0.0');
      return `${options.keyPrefix}:${ip}`;
    },
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        error: options.message,
        code: 'RATE_LIMITED',
      });
    },
  });

  return (req: Request, res: Response, next: NextFunction) => {
    if (isRateLimitBypassedForUnitTest()) {
      next();
      return;
    }
    limiter(req, res, next);
  };
}

export const authRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts. Please wait 15 minutes and try again.',
});

export const otpRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyPrefix: 'otp',
  message: 'Too many OTP requests. Please wait 15 minutes before requesting another code.',
});

export const orderRateLimiter = makeLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  keyPrefix: 'order',
  message: 'Too many order attempts from this address. Please wait a few minutes.',
});

export const trackRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 25,
  keyPrefix: 'track',
  message: 'Too many order lookup requests. Please wait before trying again.',
});

export const publicWriteRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 25,
  keyPrefix: 'pubwrite',
  message: 'Too many submissions. Please slow down and try again shortly.',
});

export const aiAssistRateLimiter = makeLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 15,
  keyPrefix: 'ai',
  message: 'AI SEO assist hourly quota reached. Please try again later.',
});

export const globalApiRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 400,
  keyPrefix: 'api',
  message: 'Too many requests. Please try again shortly.',
});

/**
 * Verifies Cloudflare Turnstile bot-protection token server-side when
 * TURNSTILE_SECRET_KEY is configured in environment variables.
 */
export async function verifyTurnstileChallenge(
  token: string | undefined,
  remoteIp?: string
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const requireTurnstile = process.env.REQUIRE_TURNSTILE === 'true';
  if (!secret) {
    if (requireTurnstile) {
      return {
        ok: false,
        error:
          'Bot protection is enforced (REQUIRE_TURNSTILE=true) but TURNSTILE_SECRET_KEY is not configured on the server.',
      };
    }
    return { ok: true, skipped: true };
  }
  const cleanToken = (token || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'Bot verification challenge is required.' };
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', cleanToken);
    if (remoteIp) form.set('remoteip', remoteIp);

    const upstream = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (!upstream.ok) {
      return { ok: false, error: 'Bot verification service unavailable.' };
    }
    const data = (await upstream.json()) as { success?: boolean };
    if (!data.success) {
      return { ok: false, error: 'Bot verification failed. Please retry.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Bot verification check failed.' };
  }
}
