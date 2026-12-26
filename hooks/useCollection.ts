import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  addRecord,
  clearCollection,
  getCollection,
  importCollection,
  matchAlbum,
  removeRecord,
  saveAlbum,
  type SaveAlbumRequest,
  saveUnmatched,
  revertRecordCoverToMusicBrainz,
  setRecordCoverPhoto,
  setRecordDateAdded,
  setRecordVinyl,
  unmatchAlbum,
} from '../services/storageService';
import { withSavedAlbum } from '../lib/artistAlbums';
import { checkFinished } from './finishedArtist';
import { setLastAdded } from './useLastAdded';
import { VinylLook, VinylRecord } from '../types';

export const collectionQueryKey = ['collection'] as const;

export function useCollectionQuery() {
  return useQuery({
    queryKey: collectionQueryKey,
    queryFn: getCollection,
    initialData: [] as VinylRecord[],
  });
}

/** Shows an added album in the collection, then checks whether it was the last one by its artist. */
async function showAdded(queryClient: QueryClient, albumId: string | undefined, show: () => Promise<unknown>): Promise<void> {
  const isOwned = () => queryClient.getQueryData<VinylRecord[]>(collectionQueryKey)?.some(({ releaseGroupId }) => releaseGroupId === albumId);
  const wasOwned = isOwned();
  await show();
  if (albumId && !wasOwned && isOwned()) {
    void checkFinished(queryClient, albumId, queryClient.getQueryData<VinylRecord[]>(collectionQueryKey) ?? []);
  }
}

/**
 * Resolves once the collection shows the record, so its add button can't be
 * pressed again in between. Resolves to false, without an error, for a duplicate.
 */
export function useAddToCollectionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (record: VinylRecord) => addRecord(record),
    onSuccess: (success, { releaseGroupId }) => {
      if (!success) return undefined;
      setLastAdded(releaseGroupId);
      return showAdded(queryClient, releaseGroupId, () => queryClient.invalidateQueries({ queryKey: collectionQueryKey }));
    },
  });
}

/** Resolves once the collection shows the change. */
export function useSaveAlbumMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (album: SaveAlbumRequest) => saveAlbum(album),
    onSuccess: (_saved, { albumId }) => showAdded(queryClient, albumId, () => queryClient.invalidateQueries({ queryKey: collectionQueryKey })),
  });
}

/** Resolves once the collection shows the album. */
export function useSaveUnmatchedMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveUnmatched,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: collectionQueryKey }),
  });
}

/** Resolves once the collection shows the album as matched. */
export function useMatchAlbumMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: matchAlbum,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: collectionQueryKey }),
  });
}

/** Resolves once the collection shows the album as unmatched. */
export function useUnmatchAlbumMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: unmatchAlbum,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: collectionQueryKey }),
  });
}

/**
 * For ticking several albums in a row: puts the saved album straight into the
 * loaded collection, instead of fetching the whole collection after each one.
 */
export function useTickAlbumMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (album: SaveAlbumRequest) => saveAlbum(album),
    onSuccess: (saved, { albumId }) =>
      showAdded(queryClient, albumId, async () => {
        // A fetch that started before this save would put the old collection back.
        await queryClient.cancelQueries({ queryKey: collectionQueryKey });
        queryClient.setQueryData<VinylRecord[]>(collectionQueryKey, (current) => withSavedAlbum(current ?? [], saved));
      }),
  });
}

/** Removes every record of an album. */
export function useRemoveAlbumMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (records: VinylRecord[]) => Promise.all(records.map((record) => removeRecord(record.id))),
    onSettled: () => queryClient.invalidateQueries({ queryKey: collectionQueryKey }),
  });
}

export function useClearCollectionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => clearCollection(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: collectionQueryKey });
    },
  });
}

export function useImportCollectionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (records: VinylRecord[]) => importCollection(records),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: collectionQueryKey });
    },
  });
}

function replaceRecordInCache(queryClient: ReturnType<typeof useQueryClient>, updated: VinylRecord) {
  queryClient.setQueryData<VinylRecord[]>(collectionQueryKey, (prev) =>
    // Genres only come with the whole collection.
    (prev ?? []).map((r) => (r.id === updated.id ? { ...updated, genres: r.genres } : r)),
  );
}

export function useSetVinylMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, vinyl }: { id: string; vinyl: VinylLook | null }) => setRecordVinyl(id, vinyl),
    onSuccess: (updated) => replaceRecordInCache(queryClient, updated),
  });
}

/** Fetches the collection again, as it comes sorted by date. */
export function useSetDateAddedMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dateAdded }: { id: string; dateAdded: number }) => setRecordDateAdded(id, dateAdded),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: collectionQueryKey }),
  });
}

export function useSetCoverPhotoMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, photo }: { id: string; photo: string }) => setRecordCoverPhoto(id, photo),
    onSuccess: (updated) => replaceRecordInCache(queryClient, updated),
  });
}

export function useRevertCoverMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => revertRecordCoverToMusicBrainz(id),
    onSuccess: (updated) => replaceRecordInCache(queryClient, updated),
  });
}
