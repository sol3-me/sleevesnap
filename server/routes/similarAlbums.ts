import { Router } from 'express';
import { logWarn, newRequestId } from '../logger.js';
import type { SimilarArtistAlbums } from '../services/similarAlbums.js';
import { MBID } from '../services/similarArtists.js';

export function createSimilarAlbumsRouter(similarTo: (albumId: string) => Promise<SimilarArtistAlbums[]>): Router {
  const router = Router();

  // GET /api/similar-albums/:albumId – by similar artists, closest first; empty when none are known
  router.get('/:albumId', async (req, res) => {
    const albumId = req.params.albumId.toLowerCase();
    if (!MBID.test(albumId)) {
      res.status(400).json({ error: 'A MusicBrainz release group id is required' });
      return;
    }
    try {
      res.json({ artists: await similarTo(albumId) });
    } catch (err) {
      logWarn('artists', newRequestId(), 'Could not load similar albums', { albumId, error: String(err) });
      res.status(502).json({ error: 'Failed to load similar albums' });
    }
  });

  return router;
}
