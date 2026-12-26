import { useState } from 'react';
import { toast } from 'sonner';
import { ownedRecords } from '../lib/artistAlbums';
import type { SearchResultGroup } from '../types';
import { useCollectionQuery, useRemoveAlbumMutation, useTickAlbumMutation } from './useCollection';

/** Ticks albums on and off in a list, several at a time if need be. Only untick what a tick would bring back (see isJustTicked). */
export function useAlbumTicks() {
  const { data: collection } = useCollectionQuery();
  const tickAlbum = useTickAlbumMutation();
  const removeAlbum = useRemoveAlbumMutation();
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());

  const toggle = async (album: SearchResultGroup) => {
    const { releaseGroupId: albumId, artist, title, firstReleaseDate: releaseDate } = album;
    const owned = ownedRecords(collection, album);
    setSavingIds((ids) => new Set(ids).add(albumId));
    try {
      if (owned.length > 0) await removeAlbum.mutateAsync(owned);
      else await tickAlbum.mutateAsync({ albumId, artist, title, editions: [], releaseDate });
    } catch {
      toast.error(`Couldn't save "${title}". Please try again.`);
    } finally {
      setSavingIds((ids) => new Set([...ids].filter((id) => id !== albumId)));
    }
  };

  return { toggle, isSaving: ({ releaseGroupId }: SearchResultGroup) => savingIds.has(releaseGroupId) };
}
