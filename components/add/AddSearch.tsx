import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useAlbumTicks } from '../../hooks/useAlbumTicks';
import { useCollectionQuery } from '../../hooks/useCollection';
import { setLastAdded } from '../../hooks/useLastAdded';
import { useOpenArtist } from '../../hooks/useOpenArtist';
import { useSettled } from '../../hooks/useSettled';
import { isJustTicked, ownedRecords } from '../../lib/artistAlbums';
import { ownedAlbumId } from '../../lib/ownedAlbum';
import { searchVinylReleaseGroups } from '../../services/vinylService';
import type { SearchResultGroup, VinylRecord } from '../../types';
import { AlbumTick } from '../AlbumTick';
import { Icons } from '../Icons';
import { SleeveWithRecord } from '../SleeveWithRecord';

/** MusicBrainz allows one request a second between everyone, so it's only asked once typing stops. */
const TYPING_PAUSE_MS = 600;
const MIN_LETTERS = 3;
const MAX_RESULTS = 8;

/** Finds an album by title, artist or both, to tick off without leaving the page. */
export function AddSearch({ onClose }: { onClose: () => void }) {
  const [input, setInput] = useState('');
  const text = input.trim();
  const settled = useSettled(text, TYPING_PAUSE_MS);
  const { data: collection, isFetched: isCollectionLoaded } = useCollectionQuery();
  const { toggle, isSaving } = useAlbumTicks();

  // Heard everywhere, as a tick being saved can't keep the focus.
  const latestClose = useRef(onClose);
  latestClose.current = onClose;
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => event.key === 'Escape' && latestClose.current();
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, []);

  const isLongEnough = text.length >= MIN_LETTERS;
  const { data, isError } = useQuery({
    queryKey: ['quick-search', settled.toLowerCase()],
    queryFn: () => searchVinylReleaseGroups({ query: settled, mode: 'quick', pageSize: MAX_RESULTS }),
    enabled: settled.length >= MIN_LETTERS,
    retry: false,
    staleTime: Infinity,
  });
  // Until the collection has loaded, every album would wrongly look unowned.
  const isWaiting = settled !== text || !isCollectionLoaded || (!data && !isError);

  return (
    <div role="search" className="relative z-20 flex min-w-0 flex-1 items-center gap-1">
      <div className="relative min-w-0 flex-1">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 [&>svg]:h-5 [&>svg]:w-5">
          <Icons.Search />
        </span>
        <input
          type="text"
          enterKeyHint="search"
          autoFocus
          autoComplete="off"
          value={input}
          onChange={(event: any) => setInput(event.target.value)}
          placeholder="Album or artist to add"
          aria-label="Album or artist to add"
          className="field h-11 py-0 pl-11 text-base"
        />
      </div>
      <button type="button" aria-label="Close the search" onClick={onClose} className="btn-icon -mr-2">
        <Icons.X />
      </button>
      {isLongEnough && (
        <div className="absolute inset-x-0 top-full mt-2 max-h-[55dvh] overflow-y-auto rounded-2xl border border-white/15 bg-vinyl-800 shadow-2xl">
          <AddSearchResults
            text={text}
            groups={isWaiting ? [] : (data?.groups ?? [])}
            state={isWaiting ? 'waiting' : isError ? 'failed' : 'done'}
            collection={collection}
            isSaving={isSaving}
            onToggle={(group) => {
              if (ownedRecords(collection, group).length === 0) setLastAdded(group.releaseGroupId);
              void toggle(group);
            }}
          />
        </div>
      )}
    </div>
  );
}

export interface AddSearchResultsProps {
  text: string;
  groups: SearchResultGroup[];
  state: 'waiting' | 'failed' | 'done';
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
}

const FOOTER = 'flex min-h-12 w-full items-center px-4 text-left text-sm font-semibold text-gray-300 transition-colors hover:bg-white/5 hover:text-white';

export function AddSearchResults({ text, groups, state, collection, isSaving, onToggle }: AddSearchResultsProps) {
  const openArtist = useOpenArtist();
  const artist = groups.find((group) => group.artist.toLowerCase() === text.trim().toLowerCase())?.artist;
  const message = { waiting: 'Looking…', failed: "Couldn't search right now. Please try again in a moment.", done: 'Nothing found.' }[state];

  return (
    <div className="divide-y divide-white/5">
      {groups.length === 0 && (
        <p role="status" className="p-4 text-sm text-gray-400">
          {message}
        </p>
      )}
      {artist && (
        <button type="button" onClick={() => void openArtist(artist)} className={FOOTER}>
          All albums by {artist}
        </button>
      )}
      {groups.map((group) => {
        const records = ownedRecords(collection, group);
        const albumId = ownedAlbumId(collection, group);
        const isOwned = records.length > 0;
        return (
          <div key={group.releaseGroupId} className="relative flex items-center gap-3 p-2">
            <SleeveWithRecord src={group.thumbnailUrl} isOwned={isOwned} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm font-semibold text-white">{group.title}</span>
              <span className="mt-0.5 block truncate text-xs text-gray-400">
                {[group.artist, group.firstReleaseDate?.slice(0, 4)].filter(Boolean).join(' · ')}
              </span>
            </span>
            {albumId && !isJustTicked(records) ? (
              // Unticking would lose what's saved with it, so that's left to its own page.
              <Link to="/albums/$albumId" params={{ albumId }} className="btn-small text-green-400 hover:text-white">
                Owned
              </Link>
            ) : (
              <AlbumTick
                title={group.title}
                isTicked={isSaving(group) ? !isOwned : isOwned}
                isSaving={isSaving(group)}
                onToggle={() => onToggle(group)}
              />
            )}
          </div>
        );
      })}
      {state !== 'waiting' && (
        <Link to="/discover" search={{ q: text }} className={FOOTER}>
          Search everything on Discover
        </Link>
      )}
    </div>
  );
}
