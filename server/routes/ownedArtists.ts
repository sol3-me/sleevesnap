import { Router } from 'express';
import { readOwnedArtists, type OwnedArtistFiller } from '../services/ownedArtists.js';

export function createOwnedArtistsRouter(filler: OwnedArtistFiller): Router {
  const router = Router();

  // GET /api/owned-artists – the artists in the collection, with their studio albums, as far as they've been looked up
  router.get('/', (req, res) => {
    filler.kick();
    res.json(readOwnedArtists(req.user!.uid));
  });

  return router;
}
