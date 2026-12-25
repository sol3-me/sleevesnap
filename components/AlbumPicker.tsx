import { useCallback, useState } from 'react';
import { useCoverMatches } from '../hooks/useCoverMatches';
import { applyFieldEdit, bestGuess, guessToFields } from '../lib/aiGuessFields';
import { searchVinylReleaseGroups, type SleevePhoto } from '../services/vinylService';
import { ScanVisionSuggestion, SearchResultGroup } from '../types';
import { AdvancedSearchFields, AdvancedSearchFieldsValue } from './AdvancedSearchFields';
import { AlbumCover } from './AlbumCover';
import { CoverMatchBadge } from './CoverMatchBadge';
import { CoverSearchStatus } from './CoverSearchStatus';

interface AlbumPickerProps {
  /** Albums already found for this photo. */
  groups: SearchResultGroup[];
  /** What the AI read, used to start the search form. */
  guesses: ScanVisionSuggestion[];
  /** Opens with the search form showing. */
  startWithSearch: boolean;
  disabled: boolean;
  /** A photo to compare the covers with. */
  sleeve?: SleevePhoto;
  onChoose: (group: SearchResultGroup) => void;
}

/** Pick the right album from what was found, or search MusicBrainz for it. */
export function AlbumPicker({ groups, guesses, startWithSearch, disabled, sleeve, onChoose }: AlbumPickerProps) {
  const [isSearching, setIsSearching] = useState(startWithSearch);
  const [fields, setFields] = useState<AdvancedSearchFieldsValue>(() => {
    const guess = bestGuess(guesses);
    return guess ? guessToFields(guess) : { title: '', artist: '', year: '', label: '' };
  });
  const [results, setResults] = useState<SearchResultGroup[] | null>(null);
  const [isLoose, setIsLoose] = useState(false);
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
      const page = await searchVinylReleaseGroups({ mode: 'indexed', intent, loosen: true, page: 1, pageSize: 10 });
      setResults(page.groups);
      setIsLoose(page.isLoose ?? false);
      setStatus('idle');
    } catch {
      setStatus('error');
    }
  };

  const getPhoto = useCallback(async () => sleeve, [sleeve]);
  const covers = useCoverMatches({
    groups: results ?? groups,
    isActive: sleeve !== undefined,
    intent: { title: fields.title.trim(), artist: fields.artist.trim(), year: fields.year.trim() },
    widensAlone: true,
    getPhoto,
  });
  const shown = covers.groups;

  return (
    <div className="mt-3 space-y-2">
      {results !== null && results.length > 0 && isLoose && (
        <p className="text-xs text-amber-200">No exact match. These are the closest we found.</p>
      )}
      {covers.state && <CoverSearchStatus state={covers.state} />}
      {shown.length > 0 && (
        <ul className="space-y-1.5">
          {shown.map((group) => (
            <li key={group.releaseGroupId}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChoose(group)}
                className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-2 text-left transition-colors hover:border-white/25 disabled:opacity-60"
              >
                <AlbumCover src={group.thumbnailUrl} className="w-12 h-12" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-white">{group.title}</span>
                    {covers.matches.includes(group.releaseGroupId) && <CoverMatchBadge />}
                  </span>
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
      {results?.length === 0 && shown.length === 0 && <p className="text-xs text-gray-400">Nothing on MusicBrainz looks like this. Check the title against the sleeve.</p>}

      {isSearching ? (
        <div className="space-y-2">
          <AdvancedSearchFields value={fields} onChange={(next) => setFields(applyFieldEdit(fields, next, guesses))} onSubmit={() => void search()} />
          {status === 'error' && <p role="alert" className="text-xs text-red-300">Search failed. Try again in a moment.</p>}
          <button
            type="button"
            onClick={() => void search()}
            disabled={!hasFields || status === 'loading'}
            className="btn btn-quiet w-full"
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
