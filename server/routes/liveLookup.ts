import { Router } from 'express';
import { accessFor } from '../liveConfig.js';
import { swatchesOf, type SwatchFiller } from '../services/coverSwatches.js';

export function createLiveLookupRouter(filler: SwatchFiller): Router {
  const router = Router();

  // GET /api/live-lookup/covers – what the user's sleeves look like, for their
  // phone to compare with its camera. Any not ready yet are fetched meanwhile.
  router.get('/covers', (req, res) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!accessFor(req.user).features.liveLookup) {
      res.status(403).json({ error: 'Live lookup is not available to you yet' });
      return;
    }
    const swatches = swatchesOf(req.user.uid);
    if (swatches.missing > 0) filler.kick(req.user.uid);
    // Always checked with the server, but only downloaded again when it has changed.
    res.set('Cache-Control', 'private, no-cache').json(swatches);
  });

  return router;
}
