import { Request, Response, NextFunction } from 'express';

interface RateEntry {
  count: number;
  resetAt: number;
}

const stores = new Map<string, Map<string, RateEntry>>();

/**
 * Creates a sliding-window rate limiter middleware keyed by client IP and optional identifier.
 * Preserves existing Express request pipeline with zero external runtime dependencies.
 */
export function createRateLimiter(options: {
  name: string;
  windowMs: number;
  maxRequests: number;
  keyByEmail?: boolean;
}) {
  if (!stores.has(options.name)) {
    stores.set(options.name, new Map());
  }
  const store = stores.get(options.name)!;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const clientIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';

    const emailKey =
      options.keyByEmail && typeof req.body?.email === 'string'
        ? `:${req.body.email.trim().toLowerCase()}`
        : '';

    const key = `${clientIp}${emailKey}`;
    const existing = store.get(key);

    if (!existing || existing.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retrySeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySeconds));
      res.status(429).json({
        success: false,
        message: `Too many attempts. Please wait ${retrySeconds} seconds before trying again.`
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
