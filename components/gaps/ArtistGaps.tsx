import type { CardDensity } from '../../lib/collectionGrid';
import type { GapsRow } from '../../lib/gaps';
import type { SearchResultGroup } from '../../types';

export interface ArtistGapsProps {
  row: GapsRow;
  /** Draws an owned album, or nothing if it's no longer in the collection. */
  drawOwned: (albumId: string) => any;
  isOwned: (group: SearchResultGroup) => boolean;
  isSaving: (group: SearchResultGroup) => boolean;
  density: CardDensity;
  perRow: number;
  isOpen: boolean;
  onOpen: () => void;
  onAsk: (group: SearchResultGroup) => void;
  gridClassName: string;
  gridTemplateColumns: string;
}

export function ArtistGaps(_props: ArtistGapsProps) {
  return null;
}
