import type { SearchResultGroup } from '../types';

interface MatchSuggestionsProps {
  title: string;
  artist: string;
  groups: SearchResultGroup[];
  /** True when nothing matched exactly, so the albums are only similar. */
  isLoose: boolean;
  disabled: boolean;
  onChoose: (group: SearchResultGroup) => void;
}

/** Albums on MusicBrainz that an unmatched album could be. */
export function MatchSuggestions(_props: MatchSuggestionsProps) {
  return null;
}
