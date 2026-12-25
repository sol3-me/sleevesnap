export interface CoverSwatches {
  covers: Array<{ recordId: string; swatch: string }>;
  missing: number;
}

export interface SwatchFiller {
  kick(userId: string): void;
  drain(userId: string): Promise<void>;
}

interface SwatchFillerDeps {
  readPhoto: (key: string) => Promise<Buffer | null>;
  fetchArt: (path: string) => Promise<Buffer | null>;
}

export function swatchesOf(_userId: string): CoverSwatches {
  return { covers: [], missing: 0 };
}

export function createSwatchFiller(_deps: SwatchFillerDeps): SwatchFiller {
  return { kick: () => {}, drain: async () => {} };
}
