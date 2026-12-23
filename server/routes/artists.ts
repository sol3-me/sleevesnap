import { Router } from 'express';

export interface SimilarArtist {
  id: string;
  name: string;
}

export function createArtistsRouter(_fetchPage: typeof fetch = fetch): Router {
  const router = Router();
  router.get('/:artistId/similar', (_req, res) => {
    res.status(501).json({ error: 'Not built yet' });
  });
  return router;
}
