import type { Album } from '../albums';
import type { ShelfSettings } from './settings';

export interface ArrangedShelf {
  albums: Album[];
  /** The text on each divider, by the position of the album it stands in front of. */
  dividers: Map<number, string>;
}

export function arrangeShelf(_albums: Album[], _by: Pick<ShelfSettings, 'dividers' | 'dividersBy'>): ArrangedShelf {
  return { albums: [], dividers: new Map() };
}
