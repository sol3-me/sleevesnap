import type { SearchResultGroup, VinylRecord } from '../../types';

export interface TickCoversProps {
  albums: SearchResultGroup[];
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
}

export function TickCovers(_props: TickCoversProps) {
  return null;
}
