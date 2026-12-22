import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addCaptures, CaptureAction, discardCapture, getCaptures, updateCapture } from '../services/captureService';
import { CaptureTray } from '../types';
import { collectionQueryKey } from './useCollection';

export const capturesQueryKey = ['captures'] as const;
const POLL_MS = 2_000;

/** The review tray. Checks for progress only while the server is identifying photos. */
export function useCapturesQuery() {
  return useQuery({
    queryKey: capturesQueryKey,
    queryFn: getCaptures,
    refetchInterval: (query) => (query.state.data?.isRunning ? POLL_MS : false),
  });
}

export function useUpdateCaptureMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: CaptureAction }) => updateCapture(id, change),
    onSettled: () => queryClient.invalidateQueries({ queryKey: capturesQueryKey }),
  });
}

export function useDiscardCaptureMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: discardCapture,
    onSuccess: (_result, id) => {
      queryClient.setQueryData<CaptureTray>(
        capturesQueryKey,
        (tray) => tray && { ...tray, items: tray.items.filter((item) => item.id !== id) },
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: capturesQueryKey }),
  });
}

export function useAddCapturesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: addCaptures,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: capturesQueryKey }),
        queryClient.invalidateQueries({ queryKey: collectionQueryKey }),
      ]),
  });
}
