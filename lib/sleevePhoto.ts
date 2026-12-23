import { toUploadPhoto } from './resizePhoto';
import { findSleeveCorners } from './sleeveCorners';
import { straighten } from './straighten';
import { FRAME_RATIO, videoSquare } from './viewfinder';

/** Small enough to search quickly on a phone, with enough detail to place the corners. */
const SEARCH_SIZE = 224;
const MAX_STRAIGHTENED_SIZE = 1280;
/** Phone cameras take far bigger photos than a sleeve needs. */
const MAX_SEARCHED_SIZE = 2000;

/**
 * Takes the photo inside the viewfinder frame, returned as bare base64. With
 * `shouldStraighten`, an angled sleeve is squared up when its corners are
 * clear; otherwise the photo is the plain frame.
 */
export function takeSleevePhoto(video: HTMLVideoElement, container: DOMRect, shouldStraighten: boolean): string {
  const frame = videoSquare(container, { width: video.videoWidth, height: video.videoHeight });
  if (!shouldStraighten) {
    return toUploadPhoto(video, { left: frame.left, top: frame.top, width: frame.size, height: frame.size });
  }

  // An angled sleeve pokes out of the frame, so take in what's around it too.
  // Grab it before searching, so the phone can't move in between.
  const size = Math.round(frame.size / FRAME_RATIO);
  const margin = (size - frame.size) / 2;
  const area = drawSquare(video, frame.left - margin, frame.top - margin, size, size);
  return (
    straightened(area) ??
    toUploadPhoto(area.canvas, { left: margin, top: margin, width: frame.size, height: frame.size })
  );
}

/** Squares up a photo of a sleeve taken with the phone's own camera, or crops it if the corners aren't clear. */
export async function sleevePhotoFromFile(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const size = Math.min(bitmap.width, bitmap.height);
    const [left, top] = [(bitmap.width - size) / 2, (bitmap.height - size) / 2];
    const area = drawSquare(bitmap, left, top, size, Math.min(size, MAX_SEARCHED_SIZE));
    return straightened(area) ?? toUploadPhoto(bitmap, { left, top, width: size, height: size });
  } finally {
    bitmap.close();
  }
}

function straightened(area: CanvasRenderingContext2D): string | null {
  const size = area.canvas.width;
  try {
    const small = drawSquare(area.canvas, 0, 0, size, SEARCH_SIZE);
    const found = findSleeveCorners(small.getImageData(0, 0, SEARCH_SIZE, SEARCH_SIZE), FRAME_RATIO);
    if (!found) return null;

    const scale = size / SEARCH_SIZE;
    // The search reports pixel centres, hence the halves.
    const [a, b, c, d] = found.map(({ x, y }) => ({ x: (x + 0.5) * scale - 0.5, y: (y + 0.5) * scale - 0.5 }));
    const longest = Math.max(...[[a, b], [b, c], [c, d], [d, a]].map(([p, q]) => Math.hypot(p!.x - q!.x, p!.y - q!.y)));
    const side = Math.min(Math.round(longest), MAX_STRAIGHTENED_SIZE);
    const flat = straighten(area.getImageData(0, 0, size, size), [a!, b!, c!, d!], side);

    const output = squareCanvas(side);
    const pixels = output.createImageData(side, side);
    pixels.data.set(flat.data);
    output.putImageData(pixels, 0, 0);
    return output.canvas.toDataURL('image/jpeg', 0.85).split(',')[1]!;
  } catch {
    // Straightening is a bonus: never lose the photo over it.
    return null;
  }
}

function squareCanvas(size: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser cannot process photos');
  return context;
}

function drawSquare(source: CanvasImageSource, left: number, top: number, from: number, to: number): CanvasRenderingContext2D {
  const context = squareCanvas(to);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, left, top, from, from, 0, 0, to, to);
  return context;
}
