import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RateLimitedError } from '../errors/app-error';

export interface RateLimitConfig {
  windowMs: number;
  /** Requests per client per window, all endpoints together. */
  max: number;
  /** Writes per client per window, counted separately (on top of `max`). */
  writeMax: number;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Per-client rate limits for /api/v1, keyed by client IP (`req.ip`, which honours
 * X-Forwarded-For only from trusted proxies; see TRUST_PROXY).
 *
 * Writes get their own, tighter budget: they are costlier and are what a runaway script
 * or abuse would hammer. Responses carry the IETF `RateLimit` / `RateLimit-Policy` headers;
 * a client over the limit gets 429 Problem Details with `Retry-After`.
 *
 * Counters live in process memory, which is right for a single API instance. With several
 * replicas, give both limiters a shared store (e.g. `rate-limit-redis`) so the limit is
 * global rather than per replica.
 */
export function rateLimiters({ windowMs, max, writeMax }: RateLimitConfig): RequestHandler[] {
  const common = {
    windowMs,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitedError()),
  } satisfies Parameters<typeof rateLimit>[0];

  return [
    rateLimit({ ...common, limit: max, identifier: 'requests' }),
    rateLimit({
      ...common,
      limit: writeMax,
      identifier: 'writes',
      skip: (req) => SAFE_METHODS.has(req.method),
    }),
  ];
}
