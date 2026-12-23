import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';

// General limiter – protects all API routes from abuse
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// Strict limiter for the scan endpoint (image hashing is CPU-bound)
export const scanLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// Bulk capture uploads: photographing records back to back needs more room than one-off scans
export const captureLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

/** What a request must pass before reaching a signed-in route. */
export function createSignedInGuards(requireAuth: RequestHandler) {
  // Only uploading a photo gets the bigger allowance, not checking on the tray.
  const capturesLimiter: RequestHandler = (req, res, next) =>
    (req.method === 'POST' && req.path === '/' ? captureLimiter : apiLimiter)(req, res, next);
  return {
    api: [apiLimiter, requireAuth],
    scan: [scanLimiter, requireAuth],
    captures: [capturesLimiter, requireAuth],
  };
}
