import { Router } from 'express';
import type { SwatchFiller } from '../services/coverSwatches.js';

export function createLiveLookupRouter(_filler: SwatchFiller): Router {
  const router = Router();
  router.get('/covers', (_req, res) => {
    res.json({ covers: [], missing: 0 });
  });
  return router;
}
