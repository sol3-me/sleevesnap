import type { Pixels } from './sleeveCorners.js';

/** What a cover looks like, reduced to numbers that can be compared with `likeness`. */
export type Fingerprint = Float32Array;

/** Pixels a side of the small picture a fingerprint is made from. Mirrored in server/services/swatch.ts. */
const SWATCH_SIDE = 24;
/** How far around each pixel counts as its surroundings. */
const SURROUNDINGS = 4;
/** Keeps a nearly plain cover's faint noise from being blown up into a pattern. */
const PLAIN = 72;

/** The fingerprint of a picture showing just the cover. */
export function fingerprintOf({ width, height, data }: Pixels): Fingerprint {
  const swatch = new Float32Array(SWATCH_SIDE * SWATCH_SIDE * 3);
  for (let row = 0; row < SWATCH_SIDE; row++) {
    const [top, bottom] = [Math.floor((row * height) / SWATCH_SIDE), Math.ceil(((row + 1) * height) / SWATCH_SIDE)];
    for (let column = 0; column < SWATCH_SIDE; column++) {
      const [left, right] = [Math.floor((column * width) / SWATCH_SIDE), Math.ceil(((column + 1) * width) / SWATCH_SIDE)];
      const count = (bottom - top) * (right - left);
      for (let channel = 0; channel < 3; channel++) {
        let total = 0;
        for (let y = top; y < bottom; y++) {
          for (let x = left; x < right; x++) total += data[(y * width + x) * 4 + channel]!;
        }
        swatch[(row * SWATCH_SIDE + column) * 3 + channel] = total / count;
      }
    }
  }
  return toFingerprint(swatch);
}

/** The fingerprint of a cover the server has already made small: base64 RGB pixels, row by row. */
export const fingerprintOfSwatch = (swatch: string): Fingerprint =>
  toFingerprint(Uint8Array.from(atob(swatch), (character) => character.charCodeAt(0)));

/** From about 0 for unrelated covers to nearly 1 for the same picture. Plainer covers score lower, as they prove less. */
export function likeness(a: Fingerprint, b: Fingerprint): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += a[i]! * b[i]!;
  return total;
}

/**
 * Keeps only how each pixel differs from its surroundings. Shop lighting, a
 * shadow or a camera's colour tint changes both alike, so it drops out.
 */
function toFingerprint(swatch: ArrayLike<number>): Fingerprint {
  const fingerprint = new Float32Array(swatch.length);
  let sumOfSquares = 0;
  for (let y = 0; y < SWATCH_SIDE; y++) {
    const [top, bottom] = [Math.max(0, y - SURROUNDINGS), Math.min(SWATCH_SIDE - 1, y + SURROUNDINGS)];
    for (let x = 0; x < SWATCH_SIDE; x++) {
      const [left, right] = [Math.max(0, x - SURROUNDINGS), Math.min(SWATCH_SIDE - 1, x + SURROUNDINGS)];
      const count = (bottom - top + 1) * (right - left + 1);
      for (let channel = 0; channel < 3; channel++) {
        let around = 0;
        for (let j = top; j <= bottom; j++) {
          for (let i = left; i <= right; i++) around += swatch[(j * SWATCH_SIDE + i) * 3 + channel]!;
        }
        const at = (y * SWATCH_SIDE + x) * 3 + channel;
        fingerprint[at] = swatch[at]! - around / count;
        sumOfSquares += fingerprint[at]! ** 2;
      }
    }
  }
  const size = Math.sqrt(sumOfSquares) + PLAIN;
  return fingerprint.map((value) => value / size);
}
