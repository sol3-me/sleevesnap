export type CardSize = 'S' | 'M' | 'L';

/** How much a card shows. Every size says which album it is; only 'full' adds the year and format. */
export type CardDensity = 'small' | 'compact' | 'full';

export interface CollectionGrid {
  gridTemplateColumns: string;
  density: CardDensity;
}

const DESKTOP_CARD_WIDTH_PX: Record<CardSize, number> = { S: 180, M: 240, L: 360 };

// Phones are too narrow for pixel widths to mean much (most presets only fit
// one column), so there the size picks the number of records per row, and
// cards shed detail as they get narrower.
const MOBILE_GRID: Record<CardSize, { perRow: number; density: CardDensity }> = {
  S: { perRow: 4, density: 'small' },
  M: { perRow: 3, density: 'compact' },
  L: { perRow: 2, density: 'full' },
};

export function collectionGridFor(size: CardSize, isMobile: boolean): CollectionGrid {
  if (isMobile) {
    const { perRow, density } = MOBILE_GRID[size];
    return { gridTemplateColumns: `repeat(${perRow}, minmax(0, 1fr))`, density };
  }
  const width = DESKTOP_CARD_WIDTH_PX[size];
  return { gridTemplateColumns: `repeat(auto-fill, minmax(${width}px, ${width}px))`, density: 'full' };
}
