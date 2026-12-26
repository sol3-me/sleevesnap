import { useState } from 'react';
import { useAlbumTicks } from '../../hooks/useAlbumTicks';
import { useCollectionQuery } from '../../hooks/useCollection';
import { useGapsRows } from '../../hooks/useOwnedArtists';
import { useSuggestionRows } from '../../hooks/useSimilarAlbums';
import { albumCoverUrls, toAlbums } from '../../lib/albums';
import { closestToDone, isFinished, isStarted } from '../../lib/gaps';
import type { SearchResultGroup, VinylRecord } from '../../types';
import { AlbumCover } from '../AlbumCover';
import { FinishedArtists } from './FinishedArtists';
import { FinishRow } from './FinishRow';
import { ListenBrainzCredit } from './ListenBrainzCredit';
import { LoadingCovers, TickCovers } from './TickCovers';

const ARTISTS_AT_FIRST = 4;
const MORE_ARTISTS = 6;
const HEADING = 'mb-3 text-lg font-bold text-white';

interface TickingProps {
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
}

/** Albums to add, based on the collection, for when nothing has been searched for. */
export function DiscoverSuggestions() {
  const { data: collection, isFetched } = useCollectionQuery();
  const { toggle, isSaving } = useAlbumTicks();
  // What's suggested is decided as these appear, so they wait for the collection.
  if (!isFetched) return null;
  const ticking: TickingProps = { collection, isSaving, onToggle: (group) => void toggle(group) };
  return (
    <div className="mt-8 space-y-9">
      <FinishArtists {...ticking} />
      <AlsoLike {...ticking} />
    </div>
  );
}

function FinishArtists({ collection, isSaving, onToggle }: TickingProps) {
  const { rows } = useGapsRows(toAlbums(collection), collection, closestToDone);
  const [count, setCount] = useState(ARTISTS_AT_FIRST);
  const started = rows.filter(isStarted);
  const finished = rows.filter(isFinished);
  if (started.length === 0) return finished.length > 0 ? <FinishedArtists artists={finished} /> : null;
  return (
    <section aria-labelledby="finish">
      <h3 id="finish" className={HEADING}>
        Finish what you've started
      </h3>
      <ul className="grid gap-2 lg:grid-cols-2 lg:gap-3">
        {started.slice(0, count).map((row) => (
          <FinishRow key={row.id} row={row} collection={collection} isSaving={isSaving} onToggle={onToggle} />
        ))}
      </ul>
      {count < started.length && (
        <button type="button" onClick={() => setCount(count + MORE_ARTISTS)} className="btn btn-quiet mt-3">
          Show more artists
        </button>
      )}
      <FinishedArtists artists={finished} />
    </section>
  );
}

function AlsoLike({ collection, isSaving, onToggle }: TickingProps) {
  const { rows, isLoading } = useSuggestionRows(collection);
  if (rows.length === 0 && !isLoading) return null;
  return (
    <section aria-labelledby="also-like">
      <h3 id="also-like" className={HEADING}>
        You might also like
      </h3>
      <div className="space-y-6">
        {rows.map(({ because, albums }) => (
          <div key={because.id}>
            <div className="mb-2 flex items-center gap-2.5">
              <AlbumCover urls={albumCoverUrls(because)} className="h-8 w-8" />
              <p className="min-w-0 truncate text-sm text-gray-400">
                Because you have <span className="font-semibold text-white">{because.title}</span>
              </p>
            </div>
            <TickCovers albums={albums} collection={collection} isSaving={isSaving} onToggle={onToggle} />
          </div>
        ))}
        {isLoading && (
          <div>
            <div className="mb-2 h-8" />
            <LoadingCovers />
          </div>
        )}
      </div>
      <ListenBrainzCredit />
    </section>
  );
}
