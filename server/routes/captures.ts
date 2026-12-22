import { randomUUID } from 'crypto';
import { Router } from 'express';
import type { AuthenticatedUser } from '../auth.js';
import { db } from '../db.js';
import { computeHash } from '../imageHash.js';
import { logWarn, newRequestId } from '../logger.js';
import { closestOwnedPhoto, PHOTO_MATCH_THRESHOLD } from '../photoMatch.js';
import {
  captureIdTaken,
  countCaptures,
  deleteCapture,
  getCapture,
  insertCapture,
  listCaptures,
  photoKey,
  updateCapture,
  type CaptureItem,
  type CaptureStatus,
} from '../services/captures/captureStore.js';
import type { CaptureWorker } from '../services/captures/captureWorker.js';
import type { CaptureGroup } from '../services/captures/matchAlbum.js';
import type { BlobStorageProvider } from '../storage/BlobStorageProvider.js';
import { isSafeExternalUrl } from '../urlUtils.js';

const MAX_ITEMS_PER_USER = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RUNNING: CaptureStatus[] = ['queued', 'identified'];

function toResponse(item: CaptureItem) {
  const { id, photoUrl, createdAt, status, guesses, matchedGroups, chosenGroup, possibleOwnedId, error } = item;
  return { id, photoUrl, createdAt, status, guesses, matchedGroups, chosenGroup, possibleOwnedId, error };
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= 500;

/** Keeps only the known fields of an album sent by the client, or null if it isn't usable. */
function parseGroup(raw: unknown): CaptureGroup | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { releaseGroupId, artist, title, releaseGroupUrl, thumbnailUrl, firstReleaseDate, primaryType } =
    raw as Record<string, unknown>;
  // The id becomes part of the artwork URL.
  if (typeof releaseGroupId !== 'string' || !/^[\w-]{1,64}$/.test(releaseGroupId)) return null;
  if (!isText(artist) || !isText(title)) return null;
  if (!isText(releaseGroupUrl) || !isSafeExternalUrl(releaseGroupUrl)) return null;
  return {
    releaseGroupId,
    artist,
    title,
    releaseGroupUrl,
    thumbnailUrl: isText(thumbnailUrl) && isSafeExternalUrl(thumbnailUrl) ? thumbnailUrl : undefined,
    firstReleaseDate: isText(firstReleaseDate) ? firstReleaseDate : undefined,
    primaryType: isText(primaryType) ? primaryType : undefined,
  };
}

/** Any edition counts as owning the album. Older records without an album id match by name, as in lib/ownedAlbum.ts. */
function ownsAlbum(userId: string, group: CaptureGroup): boolean {
  return (
    db
      .prepare(
        `SELECT 1 FROM collection WHERE user_id = ? AND (
           release_group_id = ?
           OR (release_group_id IS NULL AND lower(trim(artist)) = lower(trim(?)) AND lower(trim(title)) = lower(trim(?)))
         )`,
      )
      .get(userId, group.releaseGroupId, group.artist, group.title) !== undefined
  );
}

function addToCollection(item: CaptureItem, group: CaptureGroup): void {
  db.prepare(
    `INSERT INTO collection (
       id, user_id, artist, title, year, release_date, release_group_id, release_group_title,
       release_group_url, cover_url, thumbnail_url, cover_source, date_added, phash
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'musicbrainz', ?, ?)`,
  ).run(
    randomUUID(),
    item.userId,
    group.artist,
    group.title,
    group.firstReleaseDate?.slice(0, 4) ?? null,
    group.firstReleaseDate ?? null,
    group.releaseGroupId,
    group.title,
    group.releaseGroupUrl,
    `https://coverartarchive.org/release-group/${group.releaseGroupId}/front-500`,
    // Record cards fall back to the thumbnail when there is no official artwork.
    item.photoUrl,
    Date.now(),
    item.phash,
  );
}

/** The tray of captured photos. Every route only touches the caller's own items. */
export function createCapturesRouter(storage: BlobStorageProvider, worker: Pick<CaptureWorker, 'kick'>): Router {
  const router = Router();

  router.use((req, res, next) => {
    if (req.user) next();
    else res.status(401).json({ error: 'Authentication required' });
  });

  async function deletePhoto(photoId: string): Promise<void> {
    try {
      await storage.delete(photoKey(photoId));
    } catch (err) {
      logWarn('captures', newRequestId(), 'Could not delete photo', { photoId, error: String(err) });
    }
  }

  // The client makes the id, so a retried upload finds the item it already created.
  router.post('/', async (req, res) => {
    const user = req.user as AuthenticatedUser;
    const { id, photo } = (req.body ?? {}) as { id?: unknown; photo?: unknown };
    if (typeof id !== 'string' || !UUID.test(id) || typeof photo !== 'string' || !photo) {
      res.status(400).json({ error: 'id (a UUID) and photo are required' });
      return;
    }

    const existing = getCapture(user.uid, id);
    if (existing) {
      res.status(202).json(toResponse(existing));
      return;
    }
    if (captureIdTaken(id)) {
      res.status(409).json({ error: 'That id is already in use' });
      return;
    }
    if (countCaptures(user.uid) >= MAX_ITEMS_PER_USER) {
      res.status(409).json({ error: `Your tray is full (${MAX_ITEMS_PER_USER} photos). Review some first.` });
      return;
    }

    const image = Buffer.from(photo, 'base64');
    let phash: string;
    try {
      phash = await computeHash(image);
    } catch {
      res.status(400).json({ error: 'Could not process image' });
      return;
    }

    const { row, distance } = closestOwnedPhoto<{ id: string; phash: string | null }>(user.uid, phash);
    const possibleOwnedId = row && distance <= PHOTO_MATCH_THRESHOLD ? row.id : null;
    // The file name is the server's own id, never the client's.
    const photoId = randomUUID();
    const photoUrl = await storage.put(photoKey(photoId), image, 'image/jpeg');
    const status = possibleOwnedId ? 'possibly_owned' : 'queued';
    if (!insertCapture(user, { id, photoId, photoUrl, phash, possibleOwnedId, status })) {
      // The same upload arrived twice at once and the other one won.
      await deletePhoto(photoId);
    }

    const saved = getCapture(user.uid, id);
    if (!saved) {
      res.status(409).json({ error: 'That id is already in use' });
      return;
    }
    worker.kick();
    res.status(202).json(toResponse(saved));
  });

  router.get('/', (req, res) => {
    const items = listCaptures(req.user!.uid);
    res.json({ items: items.map(toResponse), isRunning: items.some((item) => RUNNING.includes(item.status)) });
  });

  router.patch('/:id', (req, res) => {
    const item = getCapture(req.user!.uid, req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Photo not found' });
      return;
    }

    const { action, group: rawGroup } = (req.body ?? {}) as { action?: unknown; group?: unknown };
    let applied = false;
    if (action === 'choose') {
      const chosenGroup = parseGroup(rawGroup);
      if (!chosenGroup) {
        res.status(400).json({ error: 'A valid album is required' });
        return;
      }
      applied =
        !RUNNING.includes(item.status) &&
        updateCapture(item, { status: 'ready', chosenGroup, possibleOwnedId: null, error: null });
    } else if (action === 'not_this_one') {
      applied = item.status === 'possibly_owned' && updateCapture(item, { status: 'queued', possibleOwnedId: null });
    } else if (action === 'retry') {
      // An AI result already paid for goes straight back to the free lookup.
      const status = item.guesses.length > 0 ? 'identified' : 'queued';
      applied = item.status === 'failed' && updateCapture(item, { status, attempts: 0, error: null });
    } else {
      res.status(400).json({ error: 'Unknown action' });
      return;
    }

    if (!applied) {
      res.status(409).json({ error: "This photo has changed, so that can't be done now" });
      return;
    }
    worker.kick();
    res.json(toResponse(getCapture(item.userId, item.id)!));
  });

  router.post('/add', async (req, res) => {
    const { uid } = req.user!;
    const { ids } = (req.body ?? {}) as { ids?: unknown };
    if (!Array.isArray(ids) || ids.length > MAX_ITEMS_PER_USER || !ids.every((id) => typeof id === 'string')) {
      res.status(400).json({ error: `ids must be a list of up to ${MAX_ITEMS_PER_USER} ids` });
      return;
    }

    const result = { added: [] as string[], alreadyOwned: [] as string[], skipped: [] as string[] };
    const unusedPhotos: string[] = [];
    db.transaction(() => {
      for (const id of new Set(ids as string[])) {
        const item = getCapture(uid, id);
        if (item?.status !== 'ready' || !item.chosenGroup) {
          result.skipped.push(id);
          continue;
        }
        if (ownsAlbum(uid, item.chosenGroup)) {
          result.alreadyOwned.push(id);
          unusedPhotos.push(item.photoId);
        } else {
          addToCollection(item, item.chosenGroup);
          result.added.push(id);
        }
        deleteCapture(uid, id);
      }
    })();

    await Promise.all(unusedPhotos.map(deletePhoto));
    res.json(result);
  });

  router.delete('/:id', async (req, res) => {
    const item = getCapture(req.user!.uid, req.params.id);
    if (item) {
      deleteCapture(item.userId, item.id);
      await deletePhoto(item.photoId);
    }
    res.json({ success: true });
  });

  return router;
}
