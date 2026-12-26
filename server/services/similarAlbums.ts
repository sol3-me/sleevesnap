import { db } from '../db.js';
import type { ReleaseGroupListItem } from './search/musicbrainzCatalogGateway.js';
import { VARIOUS_ARTISTS, type Artist, type FindSimilarArtists } from './similarArtists.js';

// Mirrors SimilarArtistAlbums in types.ts.
export interface SimilarArtistAlbums extends Artist {
  /** Best known first. */
  albums: ReleaseGroupListItem[];
}

interface SimilarAlbumsDeps {
  findArtist: (albumId: string) => Promise<Artist | null>;
  similarTo: FindSimilarArtists;
  /** A few of each artist's best-known albums, best first. */
  fetchBestAlbums: (artistIds: string[]) => Promise<Map<string, ReleaseGroupListItem[]>>;
  now?: () => number;
}

const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;
/** MusicBrainz lists 100 albums at most, and more artists than this could have more than that between them. */
const ARTISTS_PER_LOOKUP = 6;

/** Finds the best-known albums by artists like an album's own, closest artist first. Empty when none are known. */
export function createSimilarAlbums({ findArtist, similarTo, fetchBestAlbums, now = Date.now }: SimilarAlbumsDeps) {
  async function artistOf(albumId: string): Promise<Artist | null> {
    const known = db.prepare('SELECT artist_id AS id, artist_name AS name FROM album_artists WHERE release_group_id = ?').get(albumId) as
      | { id: string | null; name: string }
      | undefined;
    if (known) return known.id ? { id: known.id, name: known.name } : null;
    const found = await findArtist(albumId);
    return found?.id === VARIOUS_ARTISTS ? null : found;
  }

  /** Remembered for everyone, as artists are often like several others. */
  async function bestAlbumsBy(artistIds: string[]): Promise<Map<string, ReleaseGroupListItem[]>> {
    const read = db.prepare('SELECT albums FROM artist_best_albums WHERE artist_id = ? AND fetched_at > ?');
    const save = db.prepare('INSERT OR REPLACE INTO artist_best_albums (artist_id, albums, fetched_at) VALUES (?, ?, ?)');
    const best = new Map<string, ReleaseGroupListItem[]>();
    for (const id of artistIds) {
      const known = read.get(id, now() - REFRESH_MS) as { albums: string } | undefined;
      if (known) best.set(id, JSON.parse(known.albums) as ReleaseGroupListItem[]);
    }
    const unknown = artistIds.filter((id) => !best.has(id));
    for (let i = 0; i < unknown.length; i += ARTISTS_PER_LOOKUP) {
      for (const [id, albums] of await fetchBestAlbums(unknown.slice(i, i + ARTISTS_PER_LOOKUP))) {
        save.run(id, JSON.stringify(albums), now());
        best.set(id, albums);
      }
    }
    return best;
  }

  return async (albumId: string): Promise<SimilarArtistAlbums[]> => {
    const artist = await artistOf(albumId);
    if (!artist) return [];
    const similar = await similarTo(artist.id);
    const best = await bestAlbumsBy(similar.map(({ id }) => id));
    return similar.map(({ id, name }) => ({ id, name, albums: best.get(id) ?? [] })).filter(({ albums }) => albums.length > 0);
  };
}
