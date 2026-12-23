import { Corners, perspectiveOf, Pixels } from './sleeveCorners.js';

/** Redraws the area between the corners as a flat square, `size` pixels a side. */
export function straighten(image: Pixels, corners: Corners, size: number): Pixels {
  const [a, b, , d] = corners;
  const [g, h] = perspectiveOf(corners);
  const { width, height, data: from } = image;
  const to = new Uint8ClampedArray(size * size * 4);

  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      // Where this pixel of the flat square came from in the photo.
      const u = (column + 0.5) / size;
      const v = (row + 0.5) / size;
      const depth = g * u + h * v + 1;
      const x = clamp(((b.x - a.x + g * b.x) * u + (d.x - a.x + h * d.x) * v + a.x) / depth, width - 1);
      const y = clamp(((b.y - a.y + g * b.y) * u + (d.y - a.y + h * d.y) * v + a.y) / depth, height - 1);

      // Blend the four nearest pixels, or slanted lines come out jagged.
      const left = Math.floor(x);
      const top = Math.floor(y);
      const right = Math.min(left + 1, width - 1);
      const bottom = Math.min(top + 1, height - 1);
      const fx = x - left;
      const fy = y - top;
      const target = (row * size + column) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const upper = from[(top * width + left) * 4 + channel]! * (1 - fx) + from[(top * width + right) * 4 + channel]! * fx;
        const lower = from[(bottom * width + left) * 4 + channel]! * (1 - fx) + from[(bottom * width + right) * 4 + channel]! * fx;
        to[target + channel] = upper * (1 - fy) + lower * fy;
      }
      to[target + 3] = 255;
    }
  }
  return { width: size, height: size, data: to };
}

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);
