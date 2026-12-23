import type { Corners, Pixels } from './sleeveCorners';

export function straighten(_image: Pixels, _corners: Corners, size: number): Pixels {
  return { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) };
}
