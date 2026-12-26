import type { OwnedArtist, SearchResultGroup, VinylRecord } from '../types';
import type { Album } from './albums.js';

/** One artist's albums, as they were when first shown. */
export interface GapsRow {
  id: string;
  name: string;
  ownedIds: string[];
  /** Studio albums that weren't owned yet. */
  missing: SearchResultGroup[];
  /** How many studio albums there are. */
  total: number;
}

export function addGapsRows(rows: GapsRow[], _artists: OwnedArtist[], _albums: Album[], _collection: VinylRecord[]): GapsRow[] {
  return rows;
}

export function gapsThatFit(_owned: number, missing: number, _perRow: number): number {
  return missing;
}
