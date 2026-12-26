import { Router } from 'express';
import { logWarn, newRequestId } from '../logger.js';
import type { ListeningLinks } from '../services/search/listeningLinks.js';
import { fetchArtistListeningLinks, fetchReleaseGroupArtist } from '../services/search/musicbrainzCatalogGateway.js';
import { createSimilarArtists, MBID, VARIOUS_ARTISTS, type Artist, type FindSimilarArtists } from '../services/similarArtists.js';

const MAX_REMEMBERED = 1_000;
const appName = process.env.MUSICBRAINZ_APP_NAME ?? 'sleevesnap';

export function createArtistsRouter(
  similarTo: FindSimilarArtists = createSimilarArtists(),
  findArtist = (albumId: string): Promise<Artist | null> => fetchReleaseGroupArtist(albumId, appName),
  findLinks = (artistId: string): Promise<ListeningLinks> => fetchArtistListeningLinks(artistId, appName),
): Router {
  const router = Router();
  /** Who albums are by, which hardly ever changes. */
  const artistOf = new Map<string, Artist | null>();

  // GET /api/artists/:artistId/similar – closest first; empty when none are known
  router.get('/:artistId/similar', async (req, res) => {
    const artistId = req.params.artistId.toLowerCase();
    if (!MBID.test(artistId)) {
      res.status(400).json({ error: 'A MusicBrainz artist id is required' });
      return;
    }
    try {
      res.json({ artists: await similarTo(artistId) });
    } catch (err) {
      logWarn('artists', newRequestId(), 'Could not load similar artists', { artistId, error: String(err) });
      res.status(502).json({ error: 'Failed to load similar artists' });
    }
  });

  // GET /api/artists/:artistId/listening-links – their own pages on sites that play music, where MusicBrainz knows them
  router.get('/:artistId/listening-links', async (req, res) => {
    const artistId = req.params.artistId.toLowerCase();
    if (!MBID.test(artistId)) {
      res.status(400).json({ error: 'A MusicBrainz artist id is required' });
      return;
    }
    try {
      res.json({ listeningLinks: await findLinks(artistId) });
    } catch (err) {
      logWarn('artists', newRequestId(), 'Could not load where to listen', { artistId, error: String(err) });
      res.status(502).json({ error: 'Failed to load where to listen' });
    }
  });

  // GET /api/artists/of-album/:albumId – null when it's by various artists or MusicBrainz no longer has it
  router.get('/of-album/:albumId', async (req, res) => {
    const albumId = req.params.albumId.toLowerCase();
    if (!MBID.test(albumId)) {
      res.status(400).json({ error: 'A MusicBrainz release group id is required' });
      return;
    }
    try {
      let artist = artistOf.get(albumId);
      if (artist === undefined) {
        const found = await findArtist(albumId);
        artist = found?.id === VARIOUS_ARTISTS ? null : found;
        artistOf.set(albumId, artist);
        if (artistOf.size > MAX_REMEMBERED) artistOf.delete(artistOf.keys().next().value!);
      }
      res.json({ artist });
    } catch (err) {
      logWarn('artists', newRequestId(), "Could not load an album's artist", { albumId, error: String(err) });
      res.status(502).json({ error: "Failed to load the album's artist" });
    }
  });

  return router;
}
