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

const PARALLEL_UPLOADS = 2;
const FIRST_RETRY_MS = 2_000;
const MAX_RETRY_MS = 30_000;

interface PendingPhoto {
  /** Reused for every attempt, so the server can spot a photo it already has. */
  id: string;
  photo: string;
}

/**
 * Sends photos in the background. A dropped connection is retried for as long
 * as the page is open; only a refusal from the server stops an upload.
 */
export function createUploadQueue({
  upload,
  onUploaded,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: UploadQueueOptions): UploadQueue {
  const listeners = new Set<() => void>();
  let queued: PendingPhoto[] = [];
  let refused: PendingPhoto[] = [];
  let active = 0;
  let taken = 0;
  let lastError: string | null = null;
  let stopped = false;
  let current: UploadCounts = { taken: 0, uploading: 0, failed: 0, lastError: null };

  function changed(): void {
    current = { taken, uploading: stopped ? 0 : queued.length + active, failed: refused.length, lastError };
    listeners.forEach((listener) => listener());
  }

  async function send(pending: PendingPhoto): Promise<void> {
    for (let delay = FIRST_RETRY_MS; !stopped; delay = Math.min(delay * 2, MAX_RETRY_MS)) {
      try {
        await upload(pending.id, pending.photo);
        if (!stopped) onUploaded?.();
        return;
      } catch (err) {
        if (err instanceof UploadRejectedError) {
          refused.push(pending);
          lastError = err.message;
          return;
        }
        if (!stopped) await wait(delay);
      }
    }
  }

  function pump(): void {
    while (!stopped && active < PARALLEL_UPLOADS && queued.length > 0) {
      const next = queued.shift()!;
      active += 1;
      void send(next).finally(() => {
        active -= 1;
        pump();
        changed();
      });
    }
  }

  return {
    add(photo) {
      if (stopped) return;
      taken += 1;
      queued.push({ id: crypto.randomUUID(), photo });
      pump();
      changed();
    },
    retryFailed() {
      queued.push(...refused);
      refused = [];
      lastError = null;
      pump();
      changed();
    },
    discardFailed() {
      refused = [];
      lastError = null;
      changed();
    },
    stop() {
      stopped = true;
      queued = [];
      refused = [];
      changed();
    },
    counts: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
