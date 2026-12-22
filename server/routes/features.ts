import { Router } from 'express';
import { accessFor } from '../liveConfig.js';

export const featuresRouter = Router();

/**
 * GET /api/features – which in-progress features this user should see. The
 * client uses it to show or hide UI; any API a feature adds must check
 * accessFor() itself rather than trust the client.
 */
featuresRouter.get('/', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  res.set('Cache-Control', 'no-store').json(accessFor(req.user).features);
});
