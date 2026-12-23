import type { Song } from '../types';

export interface SongSide {
  heading: string;
  songs: Song[];
}

/** Splits songs into the sides of a record, or the discs of anything else. */
export function toSides(_songs: Song[]): SongSide[] {
  return [];
}

export function songLength(_seconds: number | undefined): string {
  return '';
}
