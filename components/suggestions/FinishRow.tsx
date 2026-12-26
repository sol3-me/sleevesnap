import type { GapsRow } from '../../lib/gaps';
import type { SearchResultGroup, VinylRecord } from '../../types';

export interface FinishRowProps {
  row: GapsRow;
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
}

export function FinishRow(_props: FinishRowProps) {
  return null;
}
