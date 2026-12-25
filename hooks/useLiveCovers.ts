import { useQuery } from '@tanstack/react-query';
import { getLiveCovers } from '../services/liveLookupService';

export const liveCoversQueryKey = ['live-covers'] as const;

const CHECK_AGAIN_MS = 10_000;
/** About five minutes. A cover that still can't be fetched by then waits for the next visit. */
const MOST_CHECKS = 30;

/** What the user's sleeves look like, for the camera to compare with. Keeps loading while the server fetches the rest. */
export function useLiveCovers(isOn: boolean) {
  const { data } = useQuery({
    queryKey: liveCoversQueryKey,
    queryFn: getLiveCovers,
    enabled: isOn,
    refetchInterval: ({ state }) => (state.data?.missing && state.dataUpdateCount < MOST_CHECKS ? CHECK_AGAIN_MS : false),
  });
  return isOn ? data : undefined;
}
