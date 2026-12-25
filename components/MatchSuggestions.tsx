import type { SearchResultGroup } from '../types';
import { AlbumPicker } from './AlbumPicker';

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
export function MatchSuggestions({ title, artist, groups, isLoose, disabled, onChoose }: MatchSuggestionsProps) {
  const isEmpty = groups.length === 0;
  return (
    <>
      <p className="text-sm text-gray-300">
        {isEmpty
          ? 'Nothing on MusicBrainz looks like this yet. Try other words, or come back later.'
          : isLoose
            ? 'Did you mean…'
            : 'Is it this one?'}
      </p>
      <AlbumPicker
        groups={groups}
        guesses={[{ title, artist, confidence: 0 }]}
        startWithSearch={isEmpty}
        disabled={disabled}
        onChoose={onChoose}
      />
    </>
  );
}
