import type { SearchResultGroup, VinylRecord } from '../types';

export interface ArtistAlbumSection {
  heading: string;
  groups: SearchResultGroup[];
}

export function sectionArtistAlbums(_groups: SearchResultGroup[]): ArtistAlbumSection[] {
  return [];
}

export function studioProgress(
  _groups: SearchResultGroup[],
  _hasMore: boolean,
  _collection: VinylRecord[],
): { owned: number; total: number } | null {
  return null;
}

export function ownedRecords(_collection: VinylRecord[], _album: SearchResultGroup): VinylRecord[] {
  return [];
}

export function isJustTicked(_records: VinylRecord[]): boolean {
  return false;
}

export function withSavedAlbum(collection: VinylRecord[], _saved: VinylRecord[]): VinylRecord[] {
  return collection;
}
