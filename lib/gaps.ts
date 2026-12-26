import type { OwnedArtist, SearchResultGroup, VinylRecord } from '../types';
import { filedUnder, findAlbum, sortAlbums, type Album } from './albums.js';
import { findOwnedAlbum } from './ownedAlbum.js';

/** One artist's albums, as they were when first shown. */
export interface GapsRow {
  id: string;
  name: string;
  /** Albums of any type, in the order they came out. */
  ownedIds: string[];
  /** Studio albums that weren't owned yet. */
  missing: SearchResultGroup[];
  /** How many studio albums there are. */
  total: number;
}

function toRow({ id, name, ownedIds, studioAlbums }: OwnedArtist, albums: Album[], collection: VinylRecord[]): GapsRow {
  const owned = ownedIds.flatMap((albumId) => findAlbum(albums, albumId) ?? []);
  return {
    id,
    name,
    ownedIds: sortAlbums(owned, { sort: 'year', direction: 'asc' }).map((album) => album.id),
    missing: studioAlbums.filter((group) => !findOwnedAlbum(collection, group)),
    total: studioAlbums.length,
  };
}

const asFiled = (a: GapsRow, b: GapsRow) =>
  filedUnder(a.name).localeCompare(filedUnder(b.name), undefined, { sensitivity: 'base', numeric: true });

/**
 * Adds artists that have just been looked up after the ones already shown. Those
 * keep the layout they had, so that nothing moves while albums are being added.
 */
export function addGapsRows(
  rows: GapsRow[],
  artists: OwnedArtist[],
  albums: Album[],
  collection: VinylRecord[],
  inOrder: (a: GapsRow, b: GapsRow) => number = asFiled,
): GapsRow[] {
  const shown = new Set(rows.map(({ id }) => id));
  const added = artists
    .filter(({ id, studioAlbums }) => !shown.has(id) && studioAlbums.length > 0)
    .map((artist) => toRow(artist, albums, collection))
    .sort(inOrder);
  return added.length > 0 ? [...rows, ...added] : rows;
}

/** How many gaps to show at first: enough to fill the artist's last row, with a place at the end to open the rest. */
export function gapsThatFit(owned: number, missing: number, perRow: number): number {
  const room = Math.ceil((owned + 2) / perRow) * perRow - owned;
  return missing <= room ? missing : room - 1;
}

/** Whether some studio albums are owned and some aren't. */
export const isStarted = ({ missing, total }: GapsRow): boolean => missing.length > 0 && missing.length < total;

/** Fewest missing first, then by name. */
export const closestToDone = (a: GapsRow, b: GapsRow): number => a.missing.length - b.missing.length || asFiled(a, b);

/** Whether every studio album was owned when the row was made. */
export const isFinished = ({ missing }: GapsRow): boolean => missing.length === 0;

/** The artist who has no studio albums missing now that this one has been added, if there is one. */
export function artistFinishedBy(albumId: string, artists: OwnedArtist[], collection: VinylRecord[]): OwnedArtist | undefined {
  return artists.find(
    ({ studioAlbums }) =>
      studioAlbums.some(({ releaseGroupId }) => releaseGroupId === albumId) &&
      studioAlbums.every((group) => findOwnedAlbum(collection, group)),
  );
}
