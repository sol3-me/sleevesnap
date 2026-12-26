import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { db, fillAlbumYears } from '../db.js';
import { computeHash } from '../imageHash.js';
import { createThumbnail } from '../services/thumbnail.js';
import { createStorageProvider } from '../storage/index.js';
import { isSafeExternalUrl } from '../urlUtils.js';

const storage = createStorageProvider();

export const collectionRouter = Router();

interface CollectionRow {
  id: string;
  artist: string;
  title: string;
  year: string | null;
  album_year: string | null;
  release_date: string | null;
  genre: string | null;
  format: string | null;
  country: string | null;
  release_status: string | null;
  edition: string | null;
  musicbrainz_id: string | null;
  release_group_id: string | null;
  release_group_title: string | null;
  release_group_url: string | null;
  release_url: string | null;
  discogs_url: string | null;
  thumbnail_url: string | null;
  cover_url: string | null;
  cover_source: string | null;
  date_added: number;
  notes: string | null;
  phash: string | null;
  vinyl: string | null;
  /** PastMatch[] as JSON, oldest first: the matches that ended up in this row, so they can be undone. */
  match_history: string | null;
}

/** One match, with everything it overwrote or removed. */
interface PastMatch {
  /** When it was made, in milliseconds. */
  at: number;
  /** Whether the album it was matched to was already owned. */
  joined: boolean;
  /** The unmatched album's rows from before: those that were linked, and those folded into another row. */
  linked: CollectionRow[];
  folded: CollectionRow[];
  /** Rows of the already owned album that took something over from a folded one. */
  heirs: Array<{ before: CollectionRow; after: CollectionRow }>;
}

const pastMatches = (row: CollectionRow) => JSON.parse(row.match_history ?? '[]') as PastMatch[];
const historyColumn = (matches: PastMatch[]) => (matches.length > 0 ? JSON.stringify(matches) : null);

function matchedFrom(row: CollectionRow) {
  const match = pastMatches(row).at(-1);
  if (!match) return undefined;
  const [{ artist, title }] = [...match.linked, ...match.folded];
  return { artist, title, at: match.at, joined: match.joined };
}

function rowToRecord(row: CollectionRow) {
  return {
    id: row.id,
    artist: row.artist,
    title: row.title,
    year: row.year ?? undefined,
    albumYear: row.album_year ?? undefined,
    releaseDate: row.release_date ?? undefined,
    genre: row.genre ?? undefined,
    format: row.format ?? undefined,
    country: row.country ?? undefined,
    releaseStatus: row.release_status ?? undefined,
    edition: row.edition ?? undefined,
    musicBrainzId: row.musicbrainz_id ?? undefined,
    releaseGroupId: row.release_group_id ?? undefined,
    releaseGroupTitle: row.release_group_title ?? undefined,
    releaseGroupUrl: row.release_group_url ?? undefined,
    releaseUrl: row.release_url ?? undefined,
    discogsUrl: row.discogs_url ?? undefined,
    thumbnailUrl: row.thumbnail_url ?? undefined,
    coverUrl: row.cover_url ?? undefined,
    coverSource: row.cover_source ?? 'musicbrainz',
    dateAdded: row.date_added,
    notes: row.notes ?? undefined,
    vinyl: row.vinyl ? (JSON.parse(row.vinyl) as VinylLook) : undefined,
    matchedFrom: matchedFrom(row),
  };
}

// Mirrors VinylLook in types.ts, which the server build can't import.
interface VinylLook {
  kind: string;
  main: string;
  second: string;
}
const VINYL_KINDS = ['solid', 'clear', 'splatter', 'marble', 'half'];

/** What to save for a vinyl's look, or null if it isn't one that can be drawn. */
function vinylColumn(value: unknown): string | null {
  const { kind, main, second } = (value ?? {}) as Partial<VinylLook>;
  const isColour = (colour: unknown) => typeof colour === 'string' && /^#[0-9a-f]{6}$/i.test(colour);
  return kind && VINYL_KINDS.includes(kind) && isColour(main) && isColour(second)
    ? JSON.stringify({ kind, main, second })
    : null;
}

/** Whether a request says nothing about the vinyl, asks for plain black, or gives a look that can be drawn. */
const isVinylValid = (vinyl: unknown) => vinyl === undefined || vinyl === null || vinylColumn(vinyl) !== null;

// Routes below assume the auth middleware ran; a missing user is a server
// wiring mistake, not a client error, but answering 401 keeps data safe.
function requireUid(req: Request, res: Response): string | undefined {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({ error: 'Authentication required' });
  }
  return uid;
}

// GET /api/collection
collectionRouter.get('/', (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;
  const rows = db
    .prepare(
      `SELECT collection.*, album_genres.genres FROM collection
       LEFT JOIN album_genres USING (release_group_id)
       WHERE user_id = ? ORDER BY date_added DESC`,
    )
    .all(uid) as Array<CollectionRow & { genres: string | null }>;
  res.json(
    rows.map((row) => ({ ...rowToRecord(row), genres: row.genres ? (JSON.parse(row.genres) as string[]) : undefined })),
  );
});

// PATCH /api/collection/:id/cover – set a custom cover photo, or revert to
// the MusicBrainz-sourced one. Reverting only flips cover_source back; the
// previously uploaded photo is left in storage untouched, so the user can
// toggle between the two without re-uploading each time.
collectionRouter.patch('/:id/cover', async (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;

  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM collection WHERE id = ? AND user_id = ?').get(id, uid);
  if (!existing) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }

  const { photo, source } = req.body as { photo?: string; source?: string };

  if (source === 'musicbrainz') {
    db.prepare('UPDATE collection SET cover_source = ? WHERE id = ? AND user_id = ?').run(
      'musicbrainz',
      id,
      uid,
    );
  } else if (typeof photo === 'string' && photo.length > 0) {
    let buffer: Buffer;
    let thumbBuffer: Buffer;
    try {
      buffer = Buffer.from(photo, 'base64');
      thumbBuffer = await createThumbnail(buffer);
    } catch {
      res.status(400).json({ error: 'Could not decode image' });
      return;
    }

    const stamp = Date.now();
    const coverUrl = await storage.put(`collection-covers/${id}-${stamp}.jpg`, buffer, 'image/jpeg');
    const thumbnailUrl = await storage.put(
      `collection-covers/${id}-${stamp}-thumb.jpg`,
      thumbBuffer,
      'image/jpeg',
    );

    let phash: string | null = null;
    try {
      phash = await computeHash(buffer);
    } catch (err) {
      console.warn('[collection] Could not compute pHash for uploaded cover:', err);
    }

    db.prepare(
      'UPDATE collection SET cover_url = ?, thumbnail_url = ?, cover_source = ?, phash = ? WHERE id = ? AND user_id = ?',
    ).run(coverUrl, thumbnailUrl, 'user', phash, id, uid);
  } else {
    res.status(400).json({ error: 'photo or source is required' });
    return;
  }

  const saved = db.prepare('SELECT * FROM collection WHERE id = ?').get(id) as CollectionRow;
  res.json({ success: true, record: rowToRecord(saved) });
});

// PATCH /api/collection/:id/vinyl – what this pressing's vinyl looks like, or null for plain black.
collectionRouter.patch('/:id/vinyl', (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;

  const { vinyl } = (req.body ?? {}) as { vinyl?: unknown };
  const column = vinylColumn(vinyl);
  if (vinyl !== null && !column) {
    res.status(400).json({ error: 'vinyl must have a kind and two colours, or be null' });
    return;
  }
  const { changes } = db.prepare('UPDATE collection SET vinyl = ? WHERE id = ? AND user_id = ?').run(column, req.params.id, uid);
  if (changes === 0) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }
  res.json({ record: rowToRecord(db.prepare('SELECT * FROM collection WHERE id = ?').get(req.params.id) as CollectionRow) });
});

const EARLIEST_DATE_ADDED = Date.UTC(1899, 11, 31);
const A_DAY = 24 * 60 * 60 * 1000;

// PATCH /api/collection/:id/date-added – when this pressing joined the collection, in milliseconds.
collectionRouter.patch('/:id/date-added', (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;

  const { dateAdded } = (req.body ?? {}) as { dateAdded?: unknown };
  // A day's leeway, as the user's clock may be ahead of this one.
  const isPossible =
    Number.isInteger(dateAdded) && (dateAdded as number) >= EARLIEST_DATE_ADDED && (dateAdded as number) <= Date.now() + A_DAY;
  if (!isPossible) {
    res.status(400).json({ error: 'dateAdded must be a time from 1900 until now' });
    return;
  }
  const { changes } = db.prepare('UPDATE collection SET date_added = ? WHERE id = ? AND user_id = ?').run(dateAdded, req.params.id, uid);
  if (changes === 0) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }
  res.json({ record: rowToRecord(db.prepare('SELECT * FROM collection WHERE id = ?').get(req.params.id) as CollectionRow) });
});

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const textOrNull = (value: unknown) => (isText(value) ? value : null);

/** The columns that say which edition a row is, from a release sent by the client. Null if it isn't one. */
function editionColumns(value: unknown) {
  const edition = (value ?? {}) as Record<string, unknown>;
  if (!isText(edition.musicBrainzId) || !isText(edition.artist) || !isText(edition.title)) return null;
  return {
    musicbrainz_id: edition.musicBrainzId,
    artist: edition.artist,
    title: edition.title,
    year: textOrNull(edition.year),
    release_date: textOrNull(edition.releaseDate),
    genre: textOrNull(edition.genre),
    format: textOrNull(edition.format),
    country: textOrNull(edition.country),
    release_status: textOrNull(edition.releaseStatus),
    edition: textOrNull(edition.edition),
    release_group_title: textOrNull(edition.releaseGroupTitle),
    release_group_url: textOrNull(edition.releaseGroupUrl),
    release_url: textOrNull(edition.releaseUrl),
    discogs_url: textOrNull(edition.discogsUrl),
    thumbnail_url: textOrNull(edition.thumbnailUrl),
    cover_url: textOrNull(edition.coverUrl),
  };
}

type RowChanges = Partial<Omit<CollectionRow, 'id'>>;

function insertRow(row: RowChanges & { id: string; user_id: string }): void {
  const columns = Object.keys(row);
  db.prepare(
    `INSERT INTO collection (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`,
  ).run(row);
}

function updateRow(id: string, changes: RowChanges): void {
  const assignments = Object.keys(changes).map((column) => `${column} = @${column}`);
  db.prepare(`UPDATE collection SET ${assignments.join(', ')} WHERE id = @id`).run({ ...changes, id });
}

const normalize = (value: string) => value.trim().toLowerCase();

/**
 * Stores the photo taken of a sleeve, to be the album's cover, or to fall back
 * on when the official artwork was chosen and there is none. Null if it can't
 * be read, so the album still saves.
 */
async function keepPhoto(photo: string, isCover = true): Promise<RowChanges | null> {
  try {
    const buffer = Buffer.from(photo, 'base64');
    const phash = await computeHash(buffer);
    const coverUrl = await storage.put(`scans/${randomUUID()}.jpg`, buffer, 'image/jpeg');
    return isCover ? { cover_url: coverUrl, cover_source: 'user', phash } : { thumbnail_url: coverUrl, phash };
  } catch (err) {
    console.warn('[collection] Could not keep the scanned photo, saving without it:', err);
    return null;
  }
}

/** Removes a record, passing on what the user gave it, which outlives the edition it was attached to. */
function foldInto(heirId: string, row: CollectionRow): void {
  const heir = db.prepare('SELECT * FROM collection WHERE id = ?').get(heirId) as CollectionRow;
  const takesCover = row.cover_source === 'user' && heir.cover_source !== 'user';
  updateRow(heir.id, {
    date_added: Math.min(heir.date_added, row.date_added),
    notes: heir.notes ?? row.notes,
    phash: takesCover ? row.phash : (heir.phash ?? row.phash),
    ...(takesCover && { cover_url: row.cover_url, thumbnail_url: row.thumbnail_url, cover_source: 'user' }),
    match_history: historyColumn([...pastMatches(heir), ...pastMatches(row)].sort((a, b) => a.at - b.at)),
  });
  db.prepare('DELETE FROM collection WHERE id = ?').run(row.id);
}

// PUT /api/collection/albums/:releaseGroupId – make these the owned editions
// of an album: adds the new ones and removes the rest, all or nothing. An
// album that isn't owned yet can be saved with none, to choose one later.
// `vinyl` is what the editions being added look like.
collectionRouter.put('/albums/:releaseGroupId', async (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;

  const { releaseGroupId } = req.params;
  const { artist, title, editions, releaseDate, photo, coverSource, vinyl } = (req.body ?? {}) as Record<string, unknown>;
  const parsed = Array.isArray(editions) ? editions.map(editionColumns) : [];
  const chosen = new Map(parsed.flatMap((edition) => (edition ? [[edition.musicbrainz_id, edition] as const] : [])));
  if (!isText(artist) || !isText(title) || !Array.isArray(editions) || parsed.includes(null)) {
    res.status(400).json({ error: 'artist, title and valid editions are required' });
    return;
  }

  if (!isVinylValid(vinyl)) {
    res.status(400).json({ error: 'vinyl must have a kind and two colours, or be null' });
    return;
  }

  // Older records without an album id match by name, as in lib/ownedAlbum.ts.
  const findOwned = () =>
    (db.prepare('SELECT * FROM collection WHERE user_id = ? ORDER BY date_added').all(uid) as CollectionRow[]).filter(
      (row) =>
        row.release_group_id === releaseGroupId ||
        (row.musicbrainz_id !== null && chosen.has(row.musicbrainz_id)) ||
        (row.release_group_id === null &&
          normalize(row.artist) === normalize(artist) &&
          normalize(row.title) === normalize(title)),
    );

  if (chosen.size === 0 && findOwned().length > 0) {
    res.status(400).json({ error: 'at least one edition is required for an album you own' });
    return;
  }

  const photoCover = isText(photo) && findOwned().length === 0 ? await keepPhoto(photo, coverSource !== 'musicbrainz') : null;

  const newRow = () => ({
    cover_source: 'musicbrainz',
    id: randomUUID(),
    user_id: uid,
    release_group_id: releaseGroupId,
    date_added: Date.now(),
    vinyl: vinylColumn(vinyl),
  });

  const savedIds = db.transaction(() => {
    const owned = findOwned();
    if (chosen.size === 0) {
      // It may have been added by another request while the photo was being stored.
      if (owned.length > 0) return owned.map((row) => row.id);
      const row = {
        ...newRow(),
        artist,
        title,
        year: textOrNull(releaseDate)?.slice(0, 4) ?? null,
        release_date: textOrNull(releaseDate),
        release_group_title: title,
        release_group_url: `https://musicbrainz.org/release-group/${releaseGroupId}`,
        cover_url: `https://coverartarchive.org/release-group/${releaseGroupId}/front-500`,
        ...photoCover,
      };
      insertRow(row);
      return [row.id];
    }

    const kept = owned.filter((row) => row.musicbrainz_id !== null && chosen.has(row.musicbrainz_id));
    const dropped = owned.filter((row) => !kept.includes(row));
    const keptEditions = new Set(kept.map((row) => row.musicbrainz_id));
    const added = Array.from(chosen.values()).filter((edition) => !keptEditions.has(edition.musicbrainz_id));
    const ids = kept.map((row) => row.id);

    for (const row of kept) updateRow(row.id, { release_group_id: releaseGroupId });

    for (const edition of added) {
      // Swapping one edition for another reuses the row, so the date, notes and photo stay.
      const replaced = dropped.shift();
      if (replaced) {
        // Before an edition is chosen, the thumbnail is the user's own photo of the sleeve.
        const keepThumbnail = replaced.cover_source === 'user' || replaced.musicbrainz_id === null;
        updateRow(replaced.id, {
          ...edition,
          release_group_id: releaseGroupId,
          cover_url: replaced.cover_source === 'user' ? replaced.cover_url : (edition.cover_url ?? replaced.cover_url),
          thumbnail_url: keepThumbnail ? (replaced.thumbnail_url ?? edition.thumbnail_url) : edition.thumbnail_url,
          // A different pressing doesn't look like the last one.
          vinyl: vinyl === undefined && replaced.musicbrainz_id === null ? replaced.vinyl : vinylColumn(vinyl),
        });
        ids.push(replaced.id);
      } else {
        const row = { ...edition, ...newRow(), ...(ids.length === 0 ? photoCover : null) };
        insertRow(row);
        ids.push(row.id);
      }
    }

    for (const row of dropped) foldInto(ids[0], row);
    return ids;
  })();
  fillAlbumYears();

  res.json({ records: savedAlbum(savedIds) });
});

/** An album's records as just saved. Also fingerprints its cover if nothing has yet. */
function savedAlbum(ids: string[]) {
  const saved = ids.map((id) => db.prepare('SELECT * FROM collection WHERE id = ?').get(id) as CollectionRow);
  // Lets later scans recognise the sleeve without the AI. Not awaited, so it never delays saving.
  if (saved.every((row) => !row.phash) && saved[0].cover_url) void computeAndStorePHash(saved[0].id, saved[0].cover_url);
  return saved.map(rowToRecord);
}

// POST /api/collection/unmatched – save an album that couldn't be found on
// MusicBrainz, under the title and artist the user approved. It has no
// release group until POST /:id/match gives it one.
collectionRouter.post('/unmatched', async (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;

  const { artist, title, photo, vinyl } = (req.body ?? {}) as Record<string, unknown>;
  if (!isText(artist) || !isText(title)) {
    res.status(400).json({ error: 'artist and title are required' });
    return;
  }
  if (!isVinylValid(vinyl)) {
    res.status(400).json({ error: 'vinyl must have a kind and two colours, or be null' });
    return;
  }

  const refuseIfOwned = () => {
    const owned = (db.prepare('SELECT * FROM collection WHERE user_id = ?').all(uid) as CollectionRow[]).find(
      (row) =>
        normalize(row.artist) === normalize(artist) &&
        [row.title, row.release_group_title ?? ''].some((name) => normalize(name) === normalize(title)),
    );
    if (owned) res.status(409).json({ error: 'Album already in collection', record: rowToRecord(owned) });
    return owned !== undefined;
  };

  if (refuseIfOwned()) return;
  const photoCover = isText(photo) ? await keepPhoto(photo) : null;
  // It may have been added by another request while the photo was being stored.
  if (refuseIfOwned()) return;

  const id = randomUUID();
  insertRow({
    id,
    user_id: uid,
    artist: artist.trim(),
    title: title.trim(),
    date_added: Date.now(),
    vinyl: vinylColumn(vinyl),
    cover_source: 'musicbrainz',
    ...photoCover,
  });
  res.status(201).json({ record: rowToRecord(db.prepare('SELECT * FROM collection WHERE id = ?').get(id) as CollectionRow) });
});

// POST /api/collection/:id/match – link an album saved without a match to its
// MusicBrainz release group. The date added, notes and photo stay.
collectionRouter.post('/:id/match', (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;

  const { releaseGroupId, artist, title, releaseDate } = (req.body ?? {}) as Record<string, unknown>;
  if (!isText(releaseGroupId) || !isText(artist) || !isText(title)) {
    res.status(400).json({ error: 'releaseGroupId, artist and title are required' });
    return;
  }
  const collection = db.prepare('SELECT * FROM collection WHERE user_id = ? ORDER BY date_added').all(uid) as CollectionRow[];
  const unmatched = collection.find((row) => row.id === req.params.id);
  if (!unmatched) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }
  if (unmatched.release_group_id !== null) {
    res.status(409).json({ error: 'Album is already matched' });
    return;
  }

  // Records with the same name show as one album, so they're matched as one.
  const rows = collection.filter(
    (row) =>
      row.release_group_id === null &&
      normalize(row.artist) === normalize(unmatched.artist) &&
      normalize(row.title) === normalize(unmatched.title),
  );
  const album: RowChanges = {
    artist,
    release_group_id: releaseGroupId,
    release_group_title: title,
    release_group_url: `https://musicbrainz.org/release-group/${releaseGroupId}`,
  };

  const savedIds = db.transaction(() => {
    const alreadyOwned = collection.filter((row) => row.release_group_id === releaseGroupId);
    const owned = [...alreadyOwned];
    const editions = rows.filter((row) => row.musicbrainz_id !== null);
    for (const row of editions) {
      const same = owned.find(({ musicbrainz_id }) => musicbrainz_id === row.musicbrainz_id);
      if (same) {
        foldInto(same.id, row);
      } else {
        updateRow(row.id, album);
        owned.push(row);
      }
    }
    for (const row of rows.filter(({ musicbrainz_id }) => musicbrainz_id === null)) {
      if (owned.length > 0) {
        foldInto(owned[0].id, row);
      } else {
        updateRow(row.id, {
          ...album,
          title,
          year: textOrNull(releaseDate)?.slice(0, 4) ?? null,
          release_date: textOrNull(releaseDate),
          ...(row.cover_source !== 'user' && {
            cover_url: `https://coverartarchive.org/release-group/${releaseGroupId}/front-500`,
          }),
        });
        owned.push(row);
      }
    }
    const keeper = rowById(owned[0].id)!;
    const isLinked = (row: CollectionRow) => owned.includes(row);
    const match: PastMatch = {
      at: Date.now(),
      joined: alreadyOwned.length > 0,
      linked: rows.filter(isLinked),
      folded: rows.filter((row) => !isLinked(row)),
      heirs: alreadyOwned
        // The history is kept apart, or each match would hold a copy of all those before it.
        .map((row) => ({ before: { ...row, match_history: null }, after: { ...rowById(row.id)!, match_history: null } }))
        .filter(({ before, after }) => JSON.stringify(before) !== JSON.stringify(after)),
    };
    updateRow(keeper.id, { match_history: historyColumn([...pastMatches(keeper), match]) });
    return owned.map((row) => row.id);
  })();
  fillAlbumYears();

  res.json({ records: savedAlbum(savedIds) });
});

const rowById = (id: string) => db.prepare('SELECT * FROM collection WHERE id = ?').get(id) as CollectionRow | undefined;

/** What a row says about the album and edition it was linked to, all empty. */
const UNLINKED = {
  year: null,
  album_year: null,
  release_date: null,
  genre: null,
  format: null,
  country: null,
  release_status: null,
  edition: null,
  musicbrainz_id: null,
  release_group_id: null,
  release_group_title: null,
  release_group_url: null,
  release_url: null,
  discogs_url: null,
} satisfies RowChanges;

/** A row's cover when it's the user's own photo, and otherwise none: the official one is of the wrong album. */
function ownCover(row: CollectionRow): Pick<CollectionRow, 'cover_url' | 'thumbnail_url' | 'cover_source' | 'phash'> {
  const isOwn = (url: string | null) => url !== null && /\/covers\/(scans|captures|collection-covers)\//.test(url);
  if (row.cover_source === 'user' || isOwn(row.cover_url)) {
    const thumbnail = isOwn(row.thumbnail_url) ? row.thumbnail_url : null;
    return { cover_url: row.cover_url, thumbnail_url: thumbnail, cover_source: 'user', phash: row.phash };
  }
  // "Add many" keeps its photo as the thumbnail.
  if (isOwn(row.thumbnail_url)) return { cover_url: row.thumbnail_url, thumbnail_url: null, cover_source: 'user', phash: row.phash };
  return { cover_url: null, thumbnail_url: null, cover_source: 'musicbrainz', phash: null };
}

/** Folds the wrong album's other rows into the one that stays, without their official covers. */
function foldUnlinked(heirId: string, rows: CollectionRow[]): void {
  for (const row of rows) foldInto(heirId, { ...row, ...ownCover(row), match_history: null });
}

/** Puts a linked row back to what it was, except for what the user has changed since. */
function unlinkRow(current: CollectionRow, before: CollectionRow): void {
  const hasNewCover = current.cover_source === 'user' && current.cover_url !== before.cover_url;
  updateRow(current.id, {
    ...before,
    date_added: current.date_added,
    notes: current.notes,
    vinyl: current.vinyl,
    ...(hasNewCover && ownCover(current)),
  });
}

/** Takes the album that was matched back out of the one it joined. Returns its rows. */
function separate(match: PastMatch): string[] {
  for (const row of match.folded) insertRow(row as CollectionRow & { user_id: string });
  for (const row of match.linked) {
    const current = rowById(row.id);
    if (current) unlinkRow(current, row);
    else insertRow(row as CollectionRow & { user_id: string });
  }
  for (const { before, after } of match.heirs) {
    const current = rowById(before.id);
    if (!current) continue;
    const isUntouched = (column: keyof CollectionRow) => current[column] === after[column];
    updateRow(current.id, {
      ...(isUntouched('date_added') && { date_added: before.date_added }),
      ...(isUntouched('notes') && { notes: before.notes }),
      ...(after.cover_url !== before.cover_url &&
        isUntouched('cover_url') && {
          cover_url: before.cover_url,
          thumbnail_url: before.thumbnail_url,
          cover_source: before.cover_source,
          phash: before.phash,
        }),
    });
  }
  return [...match.linked, ...match.folded].map((row) => row.id);
}

/** Puts a whole album back to what it was before its match. Returns its rows. */
function unlinkAlbum(rows: CollectionRow[], match: PastMatch): string[] {
  const survivors = match.linked.filter(({ id }) => rows.some((row) => row.id === id));
  // The matched row may have been folded into another edition's since.
  const restored = survivors.length > 0 ? survivors : [{ ...match.linked[0], id: rows[0].id }];
  for (const before of restored) unlinkRow(rows.find(({ id }) => id === before.id)!, before);
  foldUnlinked(restored[0].id, rows.filter((row) => restored.every(({ id }) => id !== row.id)));
  for (const row of match.folded) insertRow(row as CollectionRow & { user_id: string });
  return [...restored, ...match.folded].map((row) => row.id);
}

// POST /api/collection/:id/unmatch – undo the latest match of the album this
// record is in, so it can be matched again. Answers with the unmatched album.
// An album that was saved with its match has no earlier name to go back to, so
// it keeps the one it has.
collectionRouter.post('/:id/unmatch', (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;

  const collection = db.prepare('SELECT * FROM collection WHERE user_id = ? ORDER BY date_added').all(uid) as CollectionRow[];
  const record = collection.find((row) => row.id === req.params.id);
  if (!record) {
    res.status(404).json({ error: 'Record not found' });
    return;
  }
  if (record.release_group_id === null) {
    res.status(409).json({ error: 'Album is not matched' });
    return;
  }

  const rows = collection.filter((row) => row.release_group_id === record.release_group_id);
  const latest = rows
    .flatMap((row) => pastMatches(row).map((match, index) => ({ match, row, index })))
    .sort((a, b) => a.match.at - b.match.at)
    .at(-1);

  const unmatchedIds = db.transaction(() => {
    let ids: string[];
    if (latest?.match.joined) {
      updateRow(latest.row.id, { match_history: historyColumn(pastMatches(latest.row).filter((_, index) => index !== latest.index)) });
      ids = separate(latest.match);
    } else if (latest) {
      ids = unlinkAlbum(rows, latest.match);
    } else {
      const [first, ...others] = rows;
      updateRow(first.id, { ...UNLINKED, ...ownCover(first), title: first.release_group_title ?? first.title });
      foldUnlinked(first.id, others);
      ids = [first.id];
    }

    // Unmatched albums show with any other of the same name, where this one couldn't be matched again.
    const { artist, title } = rowById(ids[0])!;
    const others = (db.prepare('SELECT * FROM collection WHERE user_id = ?').all(uid) as CollectionRow[]).filter(({ id }) => !ids.includes(id));
    const isTaken = others.some((row) => normalize(row.artist) === normalize(artist) && normalize(row.title) === normalize(title));
    if (isTaken) for (const id of ids) updateRow(id, { title: `${title} (unmatched)` });
    return ids;
  })();

  res.json({ records: unmatchedIds.map((id) => rowToRecord(rowById(id)!)) });
});

// POST /api/collection  – add a record. Deduplicates by musicBrainzId when
// present (a specific pressing/edition), so a collector can own both an
// original pressing and a later reissue of the same album — falls back to
// artist+title only when neither record has a musicBrainzId to compare.
collectionRouter.post('/', (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;
  const {
    id,
    artist,
    title,
    year,
    releaseDate,
    genre,
    format,
    country,
    releaseStatus,
    edition,
    musicBrainzId,
    releaseGroupId,
    releaseGroupTitle,
    releaseGroupUrl,
    releaseUrl,
    discogsUrl,
    thumbnailUrl,
    coverUrl,
    dateAdded,
    notes,
  } = req.body;

  if (!id || !artist || !title) {
    res.status(400).json({ error: 'id, artist, and title are required' });
    return;
  }

  const existing = musicBrainzId
    ? db
        .prepare('SELECT id FROM collection WHERE user_id = ? AND musicbrainz_id = ?')
        .get(uid, musicBrainzId)
    : db
        .prepare(
          'SELECT id FROM collection WHERE user_id = ? AND lower(artist) = lower(?) AND lower(title) = lower(?) AND musicbrainz_id IS NULL',
        )
        .get(uid, artist, title);

  if (existing) {
    res.status(409).json({ error: 'Record already in collection' });
    return;
  }

  db.prepare(
    `INSERT INTO collection (
      id,
      artist,
      title,
      year,
      release_date,
      genre,
      format,
      country,
      release_status,
      edition,
      musicbrainz_id,
      release_group_id,
      release_group_title,
      release_group_url,
      release_url,
      discogs_url,
      thumbnail_url,
      cover_url,
      cover_source,
      date_added,
      notes,
      user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    artist,
    title,
    year ?? null,
    releaseDate ?? null,
    genre ?? null,
    format ?? null,
    country ?? null,
    releaseStatus ?? null,
    edition ?? null,
    musicBrainzId ?? null,
    releaseGroupId ?? null,
    releaseGroupTitle ?? null,
    releaseGroupUrl ?? null,
    releaseUrl ?? null,
    discogsUrl ?? null,
    thumbnailUrl ?? null,
    coverUrl ?? null,
    'musicbrainz',
    dateAdded ?? Date.now(),
    notes ?? null,
    uid,
  );

  fillAlbumYears();

  // Fire-and-forget: compute and store a pHash for this cover so it can be
  // matched by future scans.  We do this after responding so it never blocks.
  if (coverUrl && typeof coverUrl === 'string') {
    void computeAndStorePHash(id, coverUrl);
  }

  res.status(201).json({ success: true });
});

// POST /api/collection/import – bulk-insert an exported collection in one
// request. Client-side looping N individual POSTs would blow through
// apiLimiter's 100 req/min cap for any real collector's backup, so this
// applies the same dedup rule as the single-record POST above but in a
// single transaction. pHash computation is intentionally skipped here (see
// computeAndStorePHash) — firing a cover-art fetch per imported record would
// turn a large import into its own request storm.
collectionRouter.post('/import', (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;

  const { records } = req.body;
  if (!Array.isArray(records)) {
    res.status(400).json({ error: 'records must be an array' });
    return;
  }

  const findExisting = db.prepare(
    'SELECT id FROM collection WHERE user_id = ? AND musicbrainz_id = ?',
  );
  const findExistingByTitle = db.prepare(
    'SELECT id FROM collection WHERE user_id = ? AND lower(artist) = lower(?) AND lower(title) = lower(?) AND musicbrainz_id IS NULL',
  );
  const insert = db.prepare(
    `INSERT INTO collection (
      id, artist, title, year, release_date, genre, format, country,
      release_status, edition, musicbrainz_id, release_group_id,
      release_group_title, release_group_url, release_url, discogs_url,
      thumbnail_url, cover_url, cover_source, date_added, notes, vinyl, user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const importAll = db.transaction((entries: typeof records) => {
    let added = 0;
    let duplicates = 0;

    for (const entry of entries) {
      const {
        id, artist, title, year, releaseDate, genre, format, country,
        releaseStatus, edition, musicBrainzId, releaseGroupId,
        releaseGroupTitle, releaseGroupUrl, releaseUrl, discogsUrl,
        thumbnailUrl, coverUrl, dateAdded, notes, vinyl,
      } = entry ?? {};

      if (!id || !artist || !title) {
        continue;
      }

      const existing = musicBrainzId
        ? findExisting.get(uid, musicBrainzId)
        : findExistingByTitle.get(uid, artist, title);

      if (existing) {
        duplicates += 1;
        continue;
      }

      insert.run(
        id, artist, title, year ?? null, releaseDate ?? null, genre ?? null,
        format ?? null, country ?? null, releaseStatus ?? null, edition ?? null,
        musicBrainzId ?? null, releaseGroupId ?? null, releaseGroupTitle ?? null,
        releaseGroupUrl ?? null, releaseUrl ?? null, discogsUrl ?? null,
        thumbnailUrl ?? null, coverUrl ?? null, 'musicbrainz', dateAdded ?? Date.now(), notes ?? null,
        vinylColumn(vinyl), uid,
      );
      added += 1;
    }

    return { added, duplicates };
  });

  const result = importAll(records);
  fillAlbumYears();
  res.json(result);
});

// DELETE /api/collection – clear the entire collection for this user
collectionRouter.delete('/', (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;
  db.prepare('DELETE FROM collection WHERE user_id = ?').run(uid);
  res.json({ success: true });
});

// DELETE /api/collection/:id
collectionRouter.delete('/:id', (req, res) => {
  const uid = requireUid(req, res);
  if (!uid) return;
  const { id } = req.params;
  db.prepare('DELETE FROM collection WHERE id = ? AND user_id = ?').run(id, uid);
  res.json({ success: true });
});

/**
 * Fetches the cover image at `coverUrl`, computes a dHash, and persists it.
 * Errors are swallowed so this never crashes the server.
 */
async function computeAndStorePHash(id: string, coverUrl: string): Promise<void> {
  if (!isSafeExternalUrl(coverUrl)) {
    console.warn('[collection] Skipping pHash: unsafe URL rejected');
    return;
  }
  try {
    const res = await fetch(coverUrl, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return;
    const buf = Buffer.from(await res.arrayBuffer());
    const { computeHash } = await import('../imageHash.js');
    const hash = await computeHash(buf);
    db.prepare('UPDATE collection SET phash = ? WHERE id = ?').run(hash, id);
  } catch (err) {
    console.warn('[collection] Could not compute pHash:', err);
  }
}
