import type { ShelfSettings } from './settings';

export interface ShelfOrnamentSpot {
  key: string;
  at: number;
  before: number;
  room: number;
}
export interface ShelfRow {
  start: number;
  end: number;
  left: number;
  top: number;
  ornaments: ShelfOrnamentSpot[];
}
export interface SpineSpot {
  row: number;
  x: number;
  tilt: number;
}
export interface Bookcase {
  rows: ShelfRow[];
  spines: SpineSpot[];
  /** How wide the inside of a shelf is. */
  inner: number;
  /** The most shelves one bookcase has before another stands beside it. */
  tall: number;
}

export function buildBookcase(
  _count: number,
  _settings: Pick<ShelfSettings, 'perShelf' | 'gaps' | 'gapSeed' | 'leaning'>,
  _isPhone: boolean,
): Bookcase {
  return { rows: [], spines: [], inner: 0, tall: 4 };
}
