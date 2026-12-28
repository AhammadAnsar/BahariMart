import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RequestWithId extends Request {
  requestId?: string;
}

/**
 * Attaches a sanitized correlation X-Request-Id header to every request & response (A09, F03).
 */
export function requestIdMiddleware(req: RequestWithId, res: Response, next: NextFunction): void {
  const incoming = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'].trim() : '';
  const safeId = /^[a-zA-Z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  req.requestId = safeId;
  res.setHeader('X-Request-Id', safeId);
  next();
}

/**
 * Express 4 async route boundary wrapper ensuring rejected promises always reach
 * the centralized JSON error handler instead of causing unhandled rejections (A09).
 */
export function asyncHandler<TReq extends Request = Request>(
  fn: (req: TReq, res: Response, next: NextFunction) => Promise<void> | void
) {
  return (req: TReq, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
