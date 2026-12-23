import type { VinylRecord } from '../../types';
import type { Album } from '../albums';

/** One place on the shelf for every pressing owned. Each has its own artwork and vinyl. */
export function toPressings(albums: Album[]): Album[] {
  return albums;
}

/** For example "2016 · DE · 12\" Vinyl · 180 gram". */
export function pressingDetails(_record: VinylRecord): string {
  return '';
}
