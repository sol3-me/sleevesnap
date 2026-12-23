import type { Point } from './camera';

/** Clockwise from the top left. */
export type Corners = [Point, Point, Point, Point];

/** Same shape as the browser's ImageData, so tests don't need a browser. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export function findSleeveCorners(_image: Pixels, _frameShare: number): Corners | null {
  return null;
}
