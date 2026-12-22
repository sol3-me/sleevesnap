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
export function createKeptPhoto(_store: PhotoStore, _userId: string): KeptPhoto {
  return { keep: async () => {}, load: async () => null, forget: async () => {} };
}

/** Whether a scan ended with something to show, so the photo needn't be offered again. */
export function wasIdentified(_result: ScanResponse): boolean {
  return false;
}
