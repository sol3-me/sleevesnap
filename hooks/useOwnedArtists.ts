import { useQuery } from '@tanstack/react-query';
import { getOwnedArtists } from '../services/artistService';

const ASK_AGAIN_MS = 3000;

/** The artists in the collection and all their studio albums. More arrive while the server looks them up. */
export function useOwnedArtists() {
  return useQuery({
    queryKey: ['owned-artists'],
    queryFn: getOwnedArtists,
    refetchInterval: ({ state }) => ((state.data?.waiting ?? 0) > 0 ? ASK_AGAIN_MS : false),
  });
}
