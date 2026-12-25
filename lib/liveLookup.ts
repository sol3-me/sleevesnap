import { Fingerprint } from './coverFingerprint.js';
import type { Corners, Pixels } from './sleeveCorners.js';

export interface KnownCover {
  recordId: string;
  fingerprint: Fingerprint;
}

export interface Sighting {
  corners: Corners | null;
  recordId: string | null;
}

export interface LiveView {
  corners: Corners | null;
  albumId: string | null;
  isStranger: boolean;
}

export const NOTHING_IN_VIEW: LiveView = { corners: null, albumId: null, isStranger: false };

export const lookAt = (_view: Pixels, _covers: KnownCover[]): Sighting => ({ corners: null, recordId: null });

export const follow = (view: LiveView, _sighting: { corners: Corners | null; albumId: string | null }): LiveView => view;
