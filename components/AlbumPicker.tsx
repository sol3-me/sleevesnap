import { useState } from 'react';
import { bestGuess, guessToFields } from '../lib/aiGuessFields';
import { searchVinylReleaseGroups } from '../services/vinylService';
import { ScanVisionSuggestion, SearchResultGroup } from '../types';
import { AdvancedSearchFields, AdvancedSearchFieldsValue } from './AdvancedSearchFields';
import { AlbumCover } from './AlbumCover';

interface AlbumPickerProps {
  /** Albums already found for this photo. */
  groups: SearchResultGroup[];
  /** What the AI read, used to start the search form. */
  guesses: ScanVisionSuggestion[];
  /** Opens with the search form showing. */
  startWithSearch: boolean;
  disabled: boolean;
  onChoose: (group: SearchResultGroup) => void;
}

/** Pick the right album from what was found, or search MusicBrainz for it. */
export function AlbumPicker({ groups, guesses, startWithSearch, disabled, onChoose }: AlbumPickerProps) {
  const [isSearching, setIsSearching] = useState(startWithSearch);
  const [fields, setFields] = useState<AdvancedSearchFieldsValue>(() => {
    const guess = bestGuess(guesses);
    return guess ? guessToFields(guess) : { title: '', artist: '', year: '', label: '' };
  });
  const [results, setResults] = useState<SearchResultGroup[] | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');

  const hasFields = [fields.title, fields.artist, fields.year, fields.label].some((value) => value.trim());

  const search = async () => {
    if (!hasFields || status === 'loading') return;
    setStatus('loading');
    try {
      const intent = {
        title: fields.title.trim() || undefined,
        artist: fields.artist.trim() || undefined,
        year: fields.year.trim() || undefined,
        label: fields.label.trim() || undefined,
      };
      const page = await searchVinylReleaseGroups({ mode: 'indexed', intent, page: 1, pageSize: 10 });
      setResults(page.groups);
      setStatus('idle');
    } catch {
      setStatus('error');
    }
  };

  const shown = results ?? groups;

  return (
    <div className="mt-3 space-y-2">
      {shown.length > 0 && (
        <ul className="space-y-1.5">
          {shown.map((group) => (
            <li key={group.releaseGroupId}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChoose(group)}
                className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-2 text-left transition-colors hover:border-vinyl-accent/50 hover:bg-vinyl-accent/10 disabled:opacity-60"
              >
                <AlbumCover src={group.thumbnailUrl} className="w-12 h-12" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-white">{group.title}</span>
                  <span className="block truncate text-xs text-gray-400">
                    {[group.artist, group.firstReleaseDate?.slice(0, 4), group.primaryType, ...(group.secondaryTypes ?? [])]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {results?.length === 0 && <p className="text-xs text-gray-400">No albums found. Try fewer words.</p>}

      {isSearching ? (
        <div className="space-y-2">
          <AdvancedSearchFields value={fields} onChange={setFields} onSubmit={() => void search()} />
          {status === 'error' && <p role="alert" className="text-xs text-red-300">Search failed. Try again in a moment.</p>}
          <button
            type="button"
            onClick={() => void search()}
            disabled={!hasFields || status === 'loading'}
            className="w-full rounded-full bg-white/10 py-2.5 text-sm font-medium text-white hover:bg-white/15 transition-colors disabled:opacity-50"
          >
            {status === 'loading' ? 'Searching…' : 'Search MusicBrainz'}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setIsSearching(true)} className="text-xs text-vinyl-accent underline underline-offset-2">
          None of these? Search
        </button>
      )}
    </div>
  );
}
