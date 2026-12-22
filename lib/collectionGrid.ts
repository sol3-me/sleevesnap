export type CardSize = 'S' | 'M' | 'L';

/** How much a card shows: artwork only, artwork + title/artist, or everything. */
export type CardDensity = 'cover' | 'compact' | 'full';

export interface CollectionGrid {
  gridTemplateColumns: string;
  density: CardDensity;
}

export function collectionGridFor(_size: CardSize, _isMobile: boolean): CollectionGrid {
  return { gridTemplateColumns: '', density: 'full' };
}
