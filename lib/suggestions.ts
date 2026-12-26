import type { SearchResultGroup, SimilarArtistAlbums, VinylRecord } from '../types';
import type { Album } from './albums.js';

export function pickSeeds(_albums: Album[], _day: number, _count: number): Album[] {
  return [];
}

export function pickSuggestions(_similar: SimilarArtistAlbums[], _collection: VinylRecord[], _shown?: ReadonlySet<string>): SearchResultGroup[] {
  return [];
}
