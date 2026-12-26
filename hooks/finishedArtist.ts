import type { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { artistFinishedBy } from '../lib/gaps';
import { getOwnedArtists } from '../services/artistService';
import type { OwnedArtists, VinylRecord } from '../types';

export const ownedArtistsQueryKey = ['owned-artists'] as const;
/** Long enough to tick several albums in a row without asking each time. */
const FRESH_MS = 5000;

/** The artist's own page and the check below can both notice, but it's only said once. */
export function celebrateFinished(artist: { id: string; name: string }): void {
  toast.success(`That's every ${artist.name} studio album!`, { id: `finished-${artist.id}` });
}

/** Says so if an album that was just added was the last one missing by its artist. */
export async function checkFinished(queryClient: QueryClient, albumId: string, collection: VinylRecord[]): Promise<void> {
  try {
    const known = queryClient.getQueryData<OwnedArtists>(ownedArtistsQueryKey)?.artists ?? [];
    const isKnown = known.some(({ studioAlbums }) => studioAlbums.some(({ releaseGroupId }) => releaseGroupId === albumId));
    // Kept apart from the list on the page, where a new artist would move what's below it.
    const artists = isKnown
      ? known
      : (await queryClient.fetchQuery({ queryKey: ['owned-artists-now'], queryFn: getOwnedArtists, staleTime: FRESH_MS })).artists;
    const artist = artistFinishedBy(albumId, artists, collection);
    if (artist) celebrateFinished(artist);
  } catch {
    // The album is saved all the same.
  }
}
