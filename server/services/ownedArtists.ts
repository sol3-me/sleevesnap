import { db } from '../db.js';
import { logWarn, newRequestId } from '../logger.js';
import type { ReleaseGroupListItem } from './search/musicbrainzCatalogGateway.js';

// Mirrors OwnedArtist in types.ts.
export interface OwnedArtist {
  /** MusicBrainz artist id. */
  id: string;
  name: string;
  /** The albums of theirs in the collection, of any type. */
  ownedIds: string[];
  /** Every studio album, owned or not, oldest first. */
  studioAlbums: ReleaseGroupListItem[];
}

export interface OwnedArtistFiller {
  /** Starts looking up what's missing in the background, if it isn't already. */
  kick(): void;
  /** Works until nothing is missing, or MusicBrainz keeps failing. */
  drain(): Promise<void>;
}

interface OwnedArtistFillerDeps {
  /** Who each album is by. Albums that are gone are left out. */
  findArtists: (albumIds: string[]) => Promise<Map<string, { id: string; name: string }>>;
  fetchStudioAlbums: (artistId: string) => Promise<ReleaseGroupListItem[]>;
  /** Leaves turns at MusicBrainz for people who are searching. */
  pauseMs?: number;
  now?: () => number;
}

/** MusicBrainz's stand-in artist for compilations. */
const VARIOUS_ARTISTS = '89ad4ac3-39f7-470e-963a-56509c546377';
const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;
/** How many albums to ask about at once, which keeps the address short enough. */
const ALBUMS_PER_LOOKUP = 50;
const MAX_FAILURES = 3;

/** What each artist in someone's collection has made, as far as it's been looked up. */
export function readOwnedArtists(userId: string): { artists: OwnedArtist[]; waiting: number } {
  const rows = db
    .prepare(
      `SELECT owned.id AS albumId, by.release_group_id IS NOT NULL AS isKnown, by.artist_id AS artistId, by.artist_name AS name, made.albums
       FROM (SELECT DISTINCT release_group_id AS id FROM collection WHERE user_id = ? AND release_group_id IS NOT NULL) AS owned
       LEFT JOIN album_artists AS by ON by.release_group_id = owned.id
       LEFT JOIN artist_studio_albums AS made ON made.artist_id = by.artist_id`,
    )
    .all(userId) as Array<{ albumId: string; isKnown: number; artistId: string | null; name: string; albums: string | null }>;

  const artists = new Map<string, OwnedArtist>();
  const waiting = new Set<string>();
  for (const { albumId, isKnown, artistId, name, albums } of rows) {
    if (!isKnown) waiting.add(albumId);
    if (!artistId) continue;
    if (!albums) {
      waiting.add(artistId);
      continue;
    }
    const artist = artists.get(artistId);
    if (artist) artist.ownedIds.push(albumId);
    else artists.set(artistId, { id: artistId, name, ownedIds: [albumId], studioAlbums: JSON.parse(albums) as ReleaseGroupListItem[] });
  }
  return { artists: [...artists.values()], waiting: waiting.size };
}

/** Looks up who made every owned album, and what else they've made, and remembers it for everyone. */
export function createOwnedArtistFiller({ findArtists, fetchStudioAlbums, pauseMs = 1000, now = Date.now }: OwnedArtistFillerDeps): OwnedArtistFiller {
  let running: Promise<void> | null = null;

  const albumsWithoutArtist = () =>
    db
      .prepare(
        `SELECT DISTINCT owned.release_group_id AS id FROM collection AS owned
         LEFT JOIN album_artists AS by ON by.release_group_id = owned.release_group_id
         WHERE owned.release_group_id IS NOT NULL
           AND (by.release_group_id IS NULL OR (by.artist_id IS NULL AND by.fetched_at < ?))
         LIMIT ?`,
      )
      .all(now() - REFRESH_MS, ALBUMS_PER_LOOKUP) as Array<{ id: string }>;

  /** Those never looked up come first. */
  const artistsToLookUp = () =>
    db
      .prepare(
        `SELECT DISTINCT by.artist_id AS id, made.fetched_at FROM collection AS owned
         JOIN album_artists AS by ON by.release_group_id = owned.release_group_id
         LEFT JOIN artist_studio_albums AS made ON made.artist_id = by.artist_id
         WHERE by.artist_id IS NOT NULL AND (made.artist_id IS NULL OR made.fetched_at < ?)
         ORDER BY made.fetched_at`,
      )
      .all(now() - REFRESH_MS) as Array<{ id: string }>;

  const pause = () => new Promise((resolve) => setTimeout(resolve, pauseMs));

  async function findWhoMadeThem(): Promise<void> {
    const save = db.prepare('INSERT OR REPLACE INTO album_artists (release_group_id, artist_id, artist_name, fetched_at) VALUES (?, ?, ?, ?)');
    for (let albums = albumsWithoutArtist(); albums.length > 0; albums = albumsWithoutArtist()) {
      const found = await findArtists(albums.map(({ id }) => id));
      for (const { id } of albums) {
        const artist = found.get(id);
        const isSomeone = artist && artist.id !== VARIOUS_ARTISTS;
        save.run(id, isSomeone ? artist.id : null, isSomeone ? artist.name : null, now());
      }
      await pause();
    }
  }

  async function work(): Promise<void> {
    const requestId = newRequestId();
    try {
      await findWhoMadeThem();
    } catch (err) {
      logWarn('artists', requestId, 'Could not look up who made some albums, leaving them for now', { error: String(err) });
    }
    let failures = 0;
    for (const { id } of artistsToLookUp()) {
      try {
        const albums = await fetchStudioAlbums(id);
        db.prepare('INSERT OR REPLACE INTO artist_studio_albums (artist_id, albums, fetched_at) VALUES (?, ?, ?)').run(id, JSON.stringify(albums), now());
      } catch (err) {
        logWarn('artists', requestId, "Could not look up an artist's albums, leaving them for now", { artistId: id, error: String(err) });
        // MusicBrainz is probably busy, so the rest can wait until the next kick.
        if (++failures === MAX_FAILURES) return;
      }
      await pause();
    }
  }

  function drain(): Promise<void> {
    running ??= work().finally(() => {
      running = null;
    });
    return running;
  }

  return { kick: () => void drain(), drain };
}
