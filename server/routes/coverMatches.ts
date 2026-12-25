import { Router } from 'express';
import { db } from '../db.js';
import { logEvent, logWarn, newRequestId } from '../logger.js';
import { matchingCovers, type Cover } from '../services/coverMatch.js';
import type { BlobStorageProvider } from '../storage/index.js';

interface CoverMatchesDeps {
  storage: BlobStorageProvider;
  /** An album's official cover, or null if it has none. */
  fetchCover: (releaseGroupId: string) => Promise<Buffer | null>;
}

/** As many as a scan or a search shows at once. */
const MAX_ALBUMS = 10;
const isAlbumId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export function createCoverMatchesRouter({ storage, fetchCover }: CoverMatchesDeps): Router {
  const router = Router();

  // POST /api/cover-matches – which of these albums have a cover that looks
  // like a photo of a sleeve: one sent as base64, or the user's own photo of
  // a record they own.
  router.post('/', async (req, res) => {
    const requestId = newRequestId();
    const startedAt = Date.now();
    const { photo, recordId, releaseGroupIds } = (req.body ?? {}) as Record<string, unknown>;
    const isValid =
      Array.isArray(releaseGroupIds) &&
      releaseGroupIds.length <= MAX_ALBUMS &&
      releaseGroupIds.every(isAlbumId) &&
      (typeof photo === 'string' || typeof recordId === 'string');
    if (!isValid) {
      res.status(400).json({ error: `a photo or recordId, and up to ${MAX_ALBUMS} releaseGroupIds, are required` });
      return;
    }

    let sleeve: Buffer | null;
    if (typeof photo === 'string') {
      sleeve = Buffer.from(photo, 'base64');
    } else {
      const record = db
        .prepare('SELECT cover_url, cover_source FROM collection WHERE id = ? AND user_id = ?')
        .get(recordId, req.user?.uid) as { cover_url: string | null; cover_source: string | null } | undefined;
      if (!record) {
        res.status(404).json({ error: 'Record not found' });
        return;
      }
      const key = record.cover_source === 'user' ? record.cover_url?.split('/covers/')[1] : undefined;
      sleeve = key ? await storage.get(key) : null;
    }
    if (!sleeve) {
      res.json({ matches: [] });
      return;
    }

    const found = await Promise.all(
      (releaseGroupIds as string[]).map(async (id): Promise<Cover | null> => {
        try {
          const image = await fetchCover(id);
          return image && { id, image };
        } catch (err) {
          logWarn('covers', requestId, 'Could not fetch a cover to compare', { id, error: String(err) });
          return null;
        }
      }),
    );
    const covers = found.filter((cover) => cover !== null);
    try {
      const matches = await matchingCovers(sleeve, covers);
      logEvent('covers', requestId, 'Compared covers with a photo', { compared: covers.length, matches, ms: Date.now() - startedAt });
      res.json({ matches });
    } catch (err) {
      logWarn('covers', requestId, 'Could not read the photo to compare', { error: String(err) });
      res.status(400).json({ error: 'Could not process image' });
    }
  });

  return router;
}
