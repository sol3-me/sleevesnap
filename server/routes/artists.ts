import { Router } from 'express';
import { logWarn, newRequestId } from '../logger.js';
import { userAgent } from '../userAgent.js';

export interface SimilarArtist {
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

export function createArtistsRouter(fetchPage: typeof fetch = fetch, _findArtist?: (albumId: string) => Promise<SimilarArtist | null>): Router {
  const router = Router();
  const remembered = new Map<string, { artists: SimilarArtist[]; until: number }>();

  async function similarTo(artistId: string): Promise<SimilarArtist[]> {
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

  return router;
}

function parseArtists(body: unknown, artistId: string): SimilarArtist[] {
  if (!Array.isArray(body)) throw new Error('ListenBrainz sent something unexpected');
  return body
    .flatMap((entry): SimilarArtist[] => {
      const { artist_mbid: id, name } = (entry ?? {}) as Record<string, unknown>;
      if (typeof id !== 'string' || !MBID.test(id) || typeof name !== 'string' || !name) return [];
      return id === artistId || id === VARIOUS_ARTISTS ? [] : [{ id, name }];
    })
    .slice(0, MAX_ARTISTS);
}
