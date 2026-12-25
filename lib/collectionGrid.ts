/** Smallest first. */
const CARD_SIZES = ['XXS', 'XS', 'S', 'M', 'L'] as const;
export type CardSize = (typeof CARD_SIZES)[number];

/** The next size down (-1) or up (1), or undefined at the end. */
export function nextCardSize(size: CardSize, step: -1 | 1): CardSize | undefined {
  return CARD_SIZES[CARD_SIZES.indexOf(size) + step];
}

/** How much a card shows. 'cover' is only the artwork, the next two add the title and artist, and 'full' the year and format. */
export type CardDensity = 'cover' | 'small' | 'compact' | 'full';

export interface CollectionGrid {
  gridTemplateColumns: string;
  density: CardDensity;
}

const DESKTOP_CARD_WIDTH_PX: Record<CardSize, number> = { XXS: 72, XS: 112, S: 180, M: 240, L: 360 };

const COVER_ONLY_SIZES: readonly CardSize[] = ['XXS', 'XS'];

// Phones are too narrow for pixel widths to mean much (most presets only fit
// one column), so there the size picks the number of records per row, and
// cards shed detail as they get narrower.
const MOBILE_GRID: Record<CardSize, { perRow: number; density: CardDensity }> = {
  XXS: { perRow: 7, density: 'cover' },
  XS: { perRow: 5, density: 'cover' },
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
  return { gridTemplateColumns: `repeat(auto-fill, minmax(${width}px, 1fr))`, density: COVER_ONLY_SIZES.includes(size) ? 'cover' : 'full' };
}

/** Which records the covers under the shelf are for. */
export const COVERS_SHOWN = { shelf: 'This shelf', all: 'All' } as const;
/** Until someone chooses. */
export const COVERS_SHOWN_AT_FIRST: keyof typeof COVERS_SHOWN = 'shelf';
