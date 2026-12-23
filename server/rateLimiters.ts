import type { Request, RequestHandler } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

// Behind the proxy everyone has the same address, so signed-in people are counted by who they are.
const countBy = (req: Request) => (req.user ? `user:${req.user.uid}` : ipKeyGenerator(req.ip ?? ''));

// General limiter – protects all API routes from abuse
export const apiLimiter = rateLimit({
  keyGenerator: countBy,
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// Strict limiter for the scan endpoint (image hashing is CPU-bound)
export const scanLimiter = rateLimit({
  keyGenerator: countBy,
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// Bulk capture uploads: photographing records back to back needs more room than one-off scans
export const captureLimiter = rateLimit({
  keyGenerator: countBy,
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

/**
 * What a request must pass before reaching a signed-in route. Signing in is
 * checked first, because the limits are per user. Anyone not signed in is
 * refused there, before any route does work for them.
 */
export function createSignedInGuards(requireAuth: RequestHandler) {
  // Only uploading a photo gets the bigger allowance, not checking on the tray.
  const capturesLimiter: RequestHandler = (req, res, next) =>
    (req.method === 'POST' && req.path === '/' ? captureLimiter : apiLimiter)(req, res, next);
  return {
    api: [requireAuth, apiLimiter],
    scan: [requireAuth, scanLimiter],
    captures: [requireAuth, capturesLimiter],
  };
}
