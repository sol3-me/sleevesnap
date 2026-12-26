import type { VinylRecord } from '../types';

export type CoverSource = NonNullable<VinylRecord['coverSource']>;

interface CoverChoiceProps {
  /** Where to look for the official artwork, best first. */
  artwork: string[];
  /** The photo that was scanned. */
  photoSrc: string;
  value: CoverSource;
  disabled?: boolean;
  onChoose: (source: CoverSource) => void;
  /** There's no official artwork to choose. */
  onNoArtwork: () => void;
}

/** Asks which picture a scanned album gets as its cover. */
export function CoverChoice(_props: CoverChoiceProps) {
  return null;
}
