import type { Pixels } from './sleeveCorners.js';

export type Fingerprint = Float32Array;

export const fingerprintOf = (_image: Pixels): Fingerprint => new Float32Array();
export const fingerprintOfSwatch = (_swatch: string): Fingerprint => new Float32Array();
export const likeness = (_a: Fingerprint, _b: Fingerprint): number => 0;
