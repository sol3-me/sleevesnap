import { useQueryClient } from '@tanstack/react-query';
import { createContext, ReactNode, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { capturesQueryKey } from '../hooks/useCaptures';
import { createUploadQueue, UploadCounts, UploadQueue } from '../lib/uploadQueue';
import { uploadCapture } from '../services/captureService';

const CaptureUploadContext = createContext<UploadQueue | null>(null);

/**
 * Keeps photos uploading while the user moves around the app. Lives inside the
 * signed-in layout, so signing out drops anything unsent instead of sending it
 * under the next account.
 */
export function CaptureUploadProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [queue, setQueue] = useState<UploadQueue | null>(null);

  useEffect(() => {
    const created = createUploadQueue({
      upload: uploadCapture,
      onUploaded: () => void queryClient.invalidateQueries({ queryKey: capturesQueryKey }),
    });
    setQueue(created);

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      const { uploading, failed } = created.counts();
      if (uploading + failed > 0) event.preventDefault();
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeLeaving);
      created.stop();
    };
  }, [queryClient]);

  if (!queue) return null;
  return <CaptureUploadContext.Provider value={queue}>{children}</CaptureUploadContext.Provider>;
}

export function useCaptureUploads(): UploadQueue & { state: UploadCounts } {
  const queue = useContext(CaptureUploadContext);
  if (!queue) throw new Error('useCaptureUploads must be used within a CaptureUploadProvider');
  const state = useSyncExternalStore(queue.subscribe, queue.counts);
  return { ...queue, state };
}
