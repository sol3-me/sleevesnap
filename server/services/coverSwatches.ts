import { db } from '../db.js';
import { logWarn, newRequestId } from '../logger.js';
import { toSwatch } from './swatch.js';

/** Goes easy on the Cover Art Archive. */
const FETCHES_AT_ONCE = 4;

export interface CoverSwatches {
  /** A record has one for each picture of its sleeve. Swatches are base64 RGB pixels, row by row. */
  covers: Array<{ recordId: string; swatch: string }>;
  /** How many albums have a picture that isn't ready yet. */
  missing: number;
}

export interface SwatchFiller {
  /** Starts making a user's missing swatches in the background, if it isn't already. */
  kick(userId: string): void;
  /** Tries everything the user is missing once. */
  drain(userId: string): Promise<void>;
}

interface SwatchFillerDeps {
  /** The user's own photo, by storage key. */
  readPhoto: (key: string) => Promise<Buffer | null>;
  /** A Cover Art Archive picture, such as `release-group/<id>`. Null if there is none, throws to try again later. */
  fetchArt: (path: string) => Promise<Buffer | null>;
}

interface Row {
  id: string;
  release_group_id: string | null;
  musicbrainz_id: string | null;
  cover_url: string | null;
  thumbnail_url: string | null;
}

const isId = (value: string | null): value is string => value !== null && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

/** The storage key of a photo kept by this app. An imported address could be anything, so only plain keys count. */
const photoKey = (url: string | null) => url?.match(/\/covers\/([\w-]+\/[\w-]+\.\w+)$/)?.[1];

/** Everything the sleeve might look like: the user's photo, the album's cover and their edition's. */
function picturesOf(row: Row): string[] {
  const photo = photoKey(row.thumbnail_url) ?? photoKey(row.cover_url);
  return [
    ...(photo ? [photo] : []),
    ...(isId(row.release_group_id) ? [`release-group/${row.release_group_id}`] : []),
    ...(isId(row.musicbrainz_id) ? [`release/${row.musicbrainz_id}`] : []),
  ];
}

const isArt = (picture: string) => picture.startsWith('release-group/') || picture.startsWith('release/');

function lookUp(userId: string) {
  const rows = db
    .prepare('SELECT id, release_group_id, musicbrainz_id, cover_url, thumbnail_url FROM collection WHERE user_id = ? ORDER BY date_added DESC')
    .all(userId) as Row[];
  const find = db.prepare('SELECT swatch FROM cover_swatches WHERE picture = ?');
  return rows.map((row) => ({
    row,
    pictures: picturesOf(row).map((picture) => ({
      picture,
      // Undefined when not looked for yet, null when there is no such picture.
      swatch: (find.get(picture) as { swatch: Buffer | null } | undefined)?.swatch,
    })),
  }));
}

export function swatchesOf(userId: string): CoverSwatches {
  const found = lookUp(userId);
  const waiting = found.filter(({ pictures }) => pictures.some(({ swatch }) => swatch === undefined));
  return {
    covers: found.flatMap(({ row, pictures }) =>
      pictures.flatMap(({ swatch }) => (swatch ? [{ recordId: row.id, swatch: swatch.toString('base64') }] : [])),
    ),
    missing: new Set(waiting.map(({ row }) => row.release_group_id ?? row.id)).size,
  };
}

export function createSwatchFiller({ readPhoto, fetchArt }: SwatchFillerDeps): SwatchFiller {
  const running = new Map<string, Promise<void>>();

  async function make(picture: string, requestId: string): Promise<void> {
    let image: Buffer | null;
    try {
      image = await (isArt(picture) ? fetchArt : readPhoto)(picture);
    } catch (err) {
      logWarn('live-lookup', requestId, 'Could not fetch a cover, leaving it for next time', { picture, error: String(err) });
      return;
    }
    // One that can't be read never will be, so it counts as not having one.
    const swatch = image && (await toSwatch(image).catch(() => null));
    db.prepare('INSERT OR REPLACE INTO cover_swatches (picture, swatch, created_at) VALUES (?, ?, ?)').run(picture, swatch, Date.now());
  }

  async function work(userId: string): Promise<void> {
    const requestId = newRequestId();
    const wanted = lookUp(userId).flatMap(({ pictures }) => pictures.filter(({ swatch }) => swatch === undefined));
    const queue = [...new Set(wanted.map(({ picture }) => picture))];
    const worker = async () => {
      for (let picture = queue.shift(); picture; picture = queue.shift()) await make(picture, requestId);
    };
    await Promise.all(Array.from({ length: FETCHES_AT_ONCE }, worker));
  }

  function drain(userId: string): Promise<void> {
    const current = running.get(userId) ?? work(userId).finally(() => running.delete(userId));
    running.set(userId, current);
    return current;
  }

  return {
    kick: (userId) =>
      void drain(userId).catch((err) => logWarn('live-lookup', '-', 'Could not prepare covers', { error: String(err) })),
    drain,
  };
}
