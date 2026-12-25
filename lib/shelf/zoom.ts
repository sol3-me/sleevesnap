import type { ShelfSpot } from './scene';

/** What the zoom button does, from up close to the player or the whole bookcase. */
export function zoomFrom(spot: Exclude<ShelfSpot, 'shelf'>): { label: string; isIn: boolean; to: ShelfSpot } {
  return spot === 'bookcase'
    ? { label: 'Go to a shelf', isIn: true, to: 'shelf' }
    : { label: 'See the whole bookcase', isIn: false, to: 'bookcase' };
}
