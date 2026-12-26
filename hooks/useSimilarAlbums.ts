import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { albumReleaseGroupId, toAlbums, type Album } from '../lib/albums';
import { pickSeeds, pickSuggestions } from '../lib/suggestions';
import { getSimilarAlbums } from '../services/artistService';
import type { SearchResultGroup, SimilarArtistAlbums, VinylRecord } from '../types';

const similarAlbumsQuery = (albumId: string) => ({
  queryKey: ['similar-albums', albumId],
  queryFn: () => getSimilarAlbums(albumId),
  staleTime: Infinity,
  retry: false,
});

/** Albums like one that's owned. Chosen once, so that they stay where they are as they're ticked. */
export function useSimilarAlbums(albumId: string, collection: VinylRecord[]) {
  const { data, isPending } = useQuery(similarAlbumsQuery(albumId));
  const albums = useMemo(() => (data ? pickSuggestions(data, collection) : []), [data]);
  return { albums, isPending };
}

/** Albums to suggest because of one that's owned. */
export interface SuggestionRow {
  because: Album;
  albums: SearchResultGroup[];
}

const MAX_ROWS = 3;
/** More than are shown, as some have nothing like them. */
const MAX_SEEDS = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

function toRows(found: Array<{ because: Album; similar: SimilarArtistAlbums[] }>, collection: VinylRecord[]): SuggestionRow[] {
  const shown = new Set<string>();
  return found.flatMap(({ because, similar }) => {
    const albums = pickSuggestions(similar, collection, shown);
    for (const { releaseGroupId } of albums) shown.add(releaseGroupId);
    return albums.length > 0 ? [{ because, albums }] : [];
  });
}

/**
 * Suggestions from a few owned albums, which change each day. They're looked up one
 * at a time, so rows only ever arrive at the bottom, and are based on the collection
 * as it was when the page opened, so ticking an album doesn't move any.
 */
export function useSuggestionRows(collection: VinylRecord[]) {
  const queryClient = useQueryClient();
  const [startedWith] = useState(collection);
  const [seeds] = useState(() => pickSeeds(toAlbums(collection), Math.floor(Date.now() / DAY_MS), MAX_SEEDS));
  // Coming back to the page shows what was already found straight away.
  const [found, setFound] = useState(() => {
    const known = seeds.map((because) => ({
      because,
      similar: queryClient.getQueryData<SimilarArtistAlbums[]>(similarAlbumsQuery(albumReleaseGroupId(because)!).queryKey),
    }));
    const firstUnknown = known.findIndex(({ similar }) => !similar);
    return known.slice(0, firstUnknown < 0 ? undefined : firstUnknown).map(({ because, similar }) => ({ because, similar: similar! }));
  });
  const rows = useMemo(() => toRows(found, startedWith), [found, startedWith]);
  const next = rows.length < MAX_ROWS ? seeds[found.length] : undefined;

  useEffect(() => {
    if (!next) return;
    let isCurrent = true;
    void queryClient
      .fetchQuery(similarAlbumsQuery(albumReleaseGroupId(next)!))
      .catch((): SimilarArtistAlbums[] => [])
      .then((similar) => {
        if (isCurrent) setFound((current) => [...current, { because: next, similar }]);
      });
    return () => {
      isCurrent = false;
    };
  }, [next]);

  return { rows: rows.slice(0, MAX_ROWS), isLoading: next !== undefined };
}
