import { Router } from 'express';
import { db } from '../db.js';
import { logEvent, logWarn, newRequestId } from '../logger.js';
import { matchingCovers, type Cover } from '../services/coverMatch.js';
import type { ReleaseGroupListItem, SearchIntent } from '../services/search/musicbrainzCatalogGateway.js';
import { findByCover } from '../services/widerCoverSearch.js';
import type { BlobStorageProvider } from '../storage/index.js';

interface CoverMatchesDeps {
  storage: BlobStorageProvider;
  /** An album's official cover, or null if it has none. */
  fetchCover: (releaseGroupId: string) => Promise<Buffer | null>;
  /** Searches for the album on a sleeve, each less specific than the last. */
  widerSearches: (intent: SearchIntent) => Array<() => Promise<ReleaseGroupListItem[]>>;
}

/** Null when an owned record has no photo of the user's own. */
type Sleeve = { photo: Buffer | null } | { status: number; error: string };

/** Room for everything found for all of a scan's guesses. */
const MAX_ALBUMS = 25;
const isAlbumId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const areAlbumIds = (value: unknown): value is string[] => Array.isArray(value) && value.every(isAlbumId);

/** Covers fetched at once, to go easy on the Cover Art Archive. */
const FETCHES_AT_ONCE = 10;

export function createCoverMatchesRouter({ storage, fetchCover, widerSearches }: CoverMatchesDeps): Router {
  const router = Router();

  /** The photo to compare with: one sent as base64, or the user's own photo of a record they own. */
  async function findSleeve({ photo, recordId }: Record<string, unknown>, uid?: string): Promise<Sleeve> {
    if (typeof photo === 'string') return { photo: Buffer.from(photo, 'base64') };
    if (typeof recordId !== 'string') return { status: 400, error: 'a photo or recordId is required' };
    const record = db
      .prepare('SELECT cover_url, cover_source FROM collection WHERE id = ? AND user_id = ?')
      .get(recordId, uid) as { cover_url: string | null; cover_source: string | null } | undefined;
    if (!record) return { status: 404, error: 'Record not found' };
    const key = record.cover_source === 'user' ? record.cover_url?.split('/covers/')[1] : undefined;
    return { photo: key ? await storage.get(key) : null };
  }

  /** The ids of the albums whose cover looks like the photo. */
  async function compare(photo: Buffer, ids: string[], requestId: string): Promise<string[]> {
    const startedAt = Date.now();
    const covers: Cover[] = [];
    for (let i = 0; i < ids.length; i += FETCHES_AT_ONCE) {
      await Promise.all(
        ids.slice(i, i + FETCHES_AT_ONCE).map(async (id) => {
          try {
            const image = await fetchCover(id);
            if (image) covers.push({ id, image });
          } catch (err) {
            logWarn('covers', requestId, 'Could not fetch a cover to compare', { id, error: String(err) });
          }
        }),
      );
    }
    const matches = await matchingCovers(photo, covers);
    logEvent('covers', requestId, 'Compared covers with a photo', {
      albums: ids.length,
      covers: covers.length,
      matches,
      ms: Date.now() - startedAt,
    });
    return ids.filter((id) => matches.includes(id));
  }

  // POST /api/cover-matches – which of these albums have a cover that looks like the photo.
  router.post('/', async (req, res) => {
    const { releaseGroupIds, ...source } = (req.body ?? {}) as Record<string, unknown>;
    if (!areAlbumIds(releaseGroupIds) || releaseGroupIds.length > MAX_ALBUMS) {
      res.status(400).json({ error: `up to ${MAX_ALBUMS} releaseGroupIds are required` });
      return;
    }
    const sleeve = await findSleeve(source, req.user?.uid);
    if ('error' in sleeve) {
      res.status(sleeve.status).json({ error: sleeve.error });
      return;
    }
    const requestId = newRequestId();
    try {
      res.json({ matches: sleeve.photo ? await compare(sleeve.photo, releaseGroupIds, requestId) : [] });
    } catch (err) {
      logWarn('covers', requestId, 'Could not read the photo to compare', { error: String(err) });
      res.status(400).json({ error: 'Could not process image' });
    }
  });

  // POST /api/cover-matches/wider – searches less and less specifically for an
  // album whose cover looks like the photo, leaving out those compared already.
  router.post('/wider', async (req, res) => {
    const { intent, seen, ...source } = (req.body ?? {}) as Record<string, unknown>;
    const { title, artist, year } = (intent ?? {}) as Record<string, unknown>;
    const isTextOrMissing = (value: unknown): value is string | undefined => value === undefined || typeof value === 'string';
    const isValid = isTextOrMissing(title) && isTextOrMissing(artist) && isTextOrMissing(year) && Boolean(title || artist);
    if (!isValid || !areAlbumIds(seen)) {
      res.status(400).json({ error: 'a title or artist, and the albums already seen, are required' });
      return;
    }
    const sleeve = await findSleeve(source, req.user?.uid);
    if ('error' in sleeve) {
      res.status(sleeve.status).json({ error: sleeve.error });
      return;
    }
    const { photo } = sleeve;
    if (!photo) {
      res.json({ groups: [] });
      return;
    }
    const requestId = newRequestId();
    try {
      const groups = await findByCover({
        searches: widerSearches({ title, artist, year }),
        seen,
        compare: (albums) => compare(photo, albums.map(({ releaseGroupId }) => releaseGroupId), requestId),
      });
      res.json({ groups });
    } catch (err) {
      logWarn('covers', requestId, 'Wider search by cover failed', { error: String(err) });
      res.status(502).json({ error: 'Failed to search for the cover' });
    }
  });

  return router;
}
