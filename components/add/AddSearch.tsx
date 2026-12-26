import type { SearchResultGroup, VinylRecord } from '../../types';

export interface AddSearchResultsProps {
  text: string;
  groups: SearchResultGroup[];
  state: 'waiting' | 'failed' | 'done';
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
}

export function AddSearchResults(_props: AddSearchResultsProps) {
  return null;
}
