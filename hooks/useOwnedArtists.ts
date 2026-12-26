import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { Album } from '../lib/albums';
import { addGapsRows, type GapsRow } from '../lib/gaps';
import { ownedArtistsQueryKey } from './finishedArtist';
import { getOwnedArtists } from '../services/artistService';
import type { VinylRecord } from '../types';

const ASK_AGAIN_MS = 3000;

/** The artists in the collection and all their studio albums. More arrive while the server looks them up. */
function useOwnedArtists() {
  return useQuery({
    queryKey: ownedArtistsQueryKey,
    queryFn: getOwnedArtists,
    refetchInterval: ({ state }) => ((state.data?.waiting ?? 0) > 0 ? ASK_AGAIN_MS : false),
  });
}

/** A row for each artist, added as they're looked up. Rows keep the collection as it was then, so nothing moves. */
export function useGapsRows(albums: Album[], collection: VinylRecord[], inOrder?: (a: GapsRow, b: GapsRow) => number) {
  const { data, isError } = useOwnedArtists();
  const [rows, setRows] = useState<GapsRow[]>(() => addGapsRows([], data?.artists ?? [], albums, collection, inOrder));
  useEffect(() => {
    if (data) setRows((current) => addGapsRows(current, data.artists, albums, collection, inOrder));
  }, [data]);
  return { rows, isLoading: !data || data.waiting > 0, isError };
}
