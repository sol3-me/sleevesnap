import { Router } from 'express';
import { logWarn, newRequestId } from '../logger.js';
import { fetchReleaseGroupArtist } from '../services/search/musicbrainzCatalogGateway.js';
import { userAgent } from '../userAgent.js';

export interface Artist {
  /** MusicBrainz artist id. */
  id: string;
  name: string;
}

// ListenBrainz works out which artists the same people listen to. Its labs
// server makes no promises about staying up, so callers must cope without it.
const SIMILAR_ARTISTS_URL = 'https://labs.api.listenbrainz.org/similar-artists/json';
const ALGORITHM = 'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30';
// Generous because nothing waits for it, and new connections there can take 10 seconds.
const TIMEOUT_MS = 15_000;
const MAX_ARTISTS = 12;

const REMEMBER_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_REMEMBERED = 1_000;

const MBID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** MusicBrainz's stand-in artist for compilations. */
const VARIOUS_ARTISTS = '89ad4ac3-39f7-470e-963a-56509c546377';

const appName = process.env.MUSICBRAINZ_APP_NAME ?? 'sleevesnap';

export function createArtistsRouter(
  fetchPage: typeof fetch = fetch,
  findArtist = (albumId: string): Promise<Artist | null> => fetchReleaseGroupArtist(albumId, appName),
): Router {
  const router = Router();
  const remembered = new Map<string, { artists: Artist[]; until: number }>();
  /** Who albums are by, which hardly ever changes. */
  const artistOf = new Map<string, Artist | null>();

  async function similarTo(artistId: string): Promise<Artist[]> {
    const known = remembered.get(artistId);
    if (known && known.until > Date.now()) return known.artists;

    const url = new URL(SIMILAR_ARTISTS_URL);
    url.searchParams.set('artist_mbids', artistId);
    url.searchParams.set('algorithm', ALGORITHM);
    const res = await fetchPage(url, { headers: { 'User-Agent': userAgent() }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`ListenBrainz answered ${res.status}`);
    const artists = parseArtists(await res.json(), artistId);

    remembered.delete(artistId);
    remembered.set(artistId, { artists, until: Date.now() + REMEMBER_MS });
    if (remembered.size > MAX_REMEMBERED) remembered.delete(remembered.keys().next().value!);
    return artists;
  }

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

function parseArtists(body: unknown, artistId: string): Artist[] {
  if (!Array.isArray(body)) throw new Error('ListenBrainz sent something unexpected');
  return body
    .flatMap((entry): Artist[] => {
      const { artist_mbid: id, name } = (entry ?? {}) as Record<string, unknown>;
      if (typeof id !== 'string' || !MBID.test(id) || typeof name !== 'string' || !name) return [];
      return id === artistId || id === VARIOUS_ARTISTS ? [] : [{ id, name }];
    })
    .slice(0, MAX_ARTISTS);
}
