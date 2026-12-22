import type { VinylRecord } from '../types';

/** One album in the collection, whichever and however many editions of it are owned. */
export interface Album {
  /** The MusicBrainz release group, or the first record's id when it isn't linked to one. */
  id: string;
  title: string;
  artist: string;
  /** When the album first came out, not when this edition was pressed. */
  year?: string;
  dateAdded: number;
  /** The record whose artwork stands for the album. */
  cover: VinylRecord;
  records: VinylRecord[];
}

export const ALBUM_SORTS = { added: 'Date added', title: 'Title', artist: 'Artist', year: 'Release year' } as const;
export const ALBUM_GROUPINGS = { none: 'No grouping', artist: 'Artist', year: 'Year', decade: 'Decade' } as const;
export type AlbumSort = keyof typeof ALBUM_SORTS;
export type AlbumGrouping = keyof typeof ALBUM_GROUPINGS;

export interface AlbumSection {
  heading: string;
  albums: Album[];
}

export function toAlbums(_records: VinylRecord[]): Album[] {
  return [];
}

export function findAlbum(_albums: Album[], _id: string): Album | undefined {
  return undefined;
}

export function arrangeAlbums(_albums: Album[], _grouping: AlbumGrouping, _sort: AlbumSort): AlbumSection[] {
  return [];
}
