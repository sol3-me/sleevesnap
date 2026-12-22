import type { BlobStorageProvider } from '../../storage/BlobStorageProvider.js';
import type { VisionIdentifyResult } from '../visionProvider/index.js';
import type { CaptureGroup } from './matchAlbum.js';

export interface CaptureWorkerDeps {
  storage: Pick<BlobStorageProvider, 'get'>;
  identify: (photo: Buffer, requestId: string) => Promise<VisionIdentifyResult>;
  searchGroups: (intent: { artist: string; title: string }) => Promise<CaptureGroup[]>;
  now?: () => number;
  retryDelayMs?: number;
}

export interface CaptureWorker {
  /** Starts work in the background if it isn't already running. */
  kick(): void;
  /** Works until nothing is due. */
  drain(): Promise<void>;
  /** Resumes unfinished work now, then keeps checking for retries, resets and new days. */
  start(): void;
}

export function createCaptureWorker(_deps: CaptureWorkerDeps): CaptureWorker {
  return { kick() {}, async drain() {}, start() {} };
}
