/** The server refused this photo, so sending it again won't help. */
export class UploadRejectedError extends Error {}

export interface UploadCounts {
  /** Photos added since the queue was made. */
  taken: number;
  /** Not on the server yet, including those waiting to be retried. */
  uploading: number;
  /** Refused by the server. */
  failed: number;
  lastError: string | null;
}

export interface UploadQueue {
  add(photo: string): void;
  retryFailed(): void;
  discardFailed(): void;
  /** Drops everything not yet sent, for example when signing out. */
  stop(): void;
  counts(): UploadCounts;
  subscribe(listener: () => void): () => void;
}

interface UploadQueueOptions {
  upload: (id: string, photo: string) => Promise<void>;
  onUploaded?: () => void;
  wait?: (ms: number) => Promise<void>;
}

export function createUploadQueue(_options: UploadQueueOptions): UploadQueue {
  const none: UploadCounts = { taken: 0, uploading: 0, failed: 0, lastError: null };
  return { add() {}, retryFailed() {}, discardFailed() {}, stop() {}, counts: () => none, subscribe: () => () => {} };
}
