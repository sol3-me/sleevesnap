import type { ScanResponse } from '../types';

/** Somewhere on this device to put a photo. */
export interface PhotoStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, photo: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface KeptPhoto {
  keep(photo: string): Promise<void>;
  load(): Promise<string | null>;
  forget(): Promise<void>;
}

/** The user's last photo, kept on this device until it has been identified. */
export function createKeptPhoto(store: PhotoStore, userId: string): KeptPhoto {
  // Storage can be full or blocked. Losing the safety net must never lose the scan.
  const attempt = <T>(action: () => Promise<T>) => action().catch(() => undefined);
  return {
    keep: async (photo) => void (await attempt(() => store.set(userId, photo))),
    load: async () => (await attempt(() => store.get(userId))) ?? null,
    forget: async () => void (await attempt(() => store.delete(userId))),
  };
}

/** Whether a scan ended with something to show, so the photo needn't be offered again. */
export function wasIdentified(result: ScanResponse): boolean {
  return result.matched || Boolean(result.vision?.guesses.length);
}
