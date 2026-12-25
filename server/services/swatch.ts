import { Jimp } from 'jimp';

/** Pixels a side. Mirrors SWATCH_SIDE in lib/coverFingerprint.ts, which the server build can't import. */
const SWATCH_SIDE = 24;

/** A picture made tiny, as RGB pixels row by row. Each is the average of its area, as Jimp's own resizing skips pixels. */
export async function toSwatch(picture: Buffer): Promise<Buffer> {
  const { width, height, data } = (await Jimp.fromBuffer(picture)).bitmap;
  const swatch = Buffer.alloc(SWATCH_SIDE * SWATCH_SIDE * 3);
  for (let row = 0; row < SWATCH_SIDE; row++) {
    const [top, bottom] = [Math.floor((row * height) / SWATCH_SIDE), Math.ceil(((row + 1) * height) / SWATCH_SIDE)];
    for (let column = 0; column < SWATCH_SIDE; column++) {
      const [left, right] = [Math.floor((column * width) / SWATCH_SIDE), Math.ceil(((column + 1) * width) / SWATCH_SIDE)];
      for (let channel = 0; channel < 3; channel++) {
        let total = 0;
        for (let y = top; y < bottom; y++) {
          for (let x = left; x < right; x++) total += data[(y * width + x) * 4 + channel]!;
        }
        swatch[(row * SWATCH_SIDE + column) * 3 + channel] = Math.round(total / ((bottom - top) * (right - left)));
      }
    }
  }
  return swatch;
}
