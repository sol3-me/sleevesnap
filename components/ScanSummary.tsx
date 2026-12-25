import type { ReactNode } from 'react';
import type { ScanVisionSuggestion, SearchResultGroup } from '../types';

interface ScanSummaryProps {
  /** The user's own photo. */
  photoSrc?: string;
  onDownloadPhoto?: () => void;
  /** The album on top of the results. */
  top?: SearchResultGroup;
  /** True when the album's cover is the one in the photo. */
  isCoverMatch: boolean;
  /** True when the results came from one of the AI's guesses, not the user's own search. */
  isGuessed: boolean;
  /** The AI's best guess, for when there are no results. */
  guess?: ScanVisionSuggestion;
  isOwned?: boolean;
  /** What to say when there's neither an album nor a guess. */
  fallback: string;
  children?: ReactNode;
}

/** The likeliest album for a photo, and how sure that is. */
export function ScanSummary(_props: ScanSummaryProps) {
  return null;
}
