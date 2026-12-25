import type { ShelfSpot } from './scene';

/** What the zoom button does. Going to a shelf always pulls out a record, so it only goes between the player and the whole bookcase. */
export function zoomFrom(spot: Exclude<ShelfSpot, 'shelf'>): { label: string; isIn: boolean; to: 'player' | 'bookcase' } {
  return spot === 'bookcase'
    ? { label: 'Zoom in on the player', isIn: true, to: 'player' }
    : { label: 'See the whole bookcase', isIn: false, to: 'bookcase' };
}
