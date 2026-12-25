import { toUploadPhoto } from './resizePhoto';
import { findSleeveCorners } from './sleeveCorners';
import { straighten } from './straighten';
import { FRAME_RATIO, Square, videoSquare } from './viewfinder';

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
  const { left, top, size, margin } = withMargin(frame);
  const area = drawSquare(video, left, top, size, size);
  return (
    straightened(area) ??
    toUploadPhoto(area.canvas, { left: margin, top: margin, width: frame.size, height: frame.size })
  );
}

const STRAIGHT_PHOTO_TRIES = 8;
/** Cut from a cover's edges, as corners can be a pixel or two out and would let the background show. */
const COVER_TRIM = 0.03;

/** Photographs a sleeve squared up to its corners, trying a few frames as some miss them. Falls back to the plain frame. */
export async function takeStraightPhoto(video: HTMLVideoElement, container: DOMRect): Promise<string> {
  const plain = takeSleevePhoto(video, container, false);
  const { left, top, size } = withMargin(videoSquare(container, { width: video.videoWidth, height: video.videoHeight }));
  for (let i = 0; i < STRAIGHT_PHOTO_TRIES && video.videoWidth > 0; i++) {
    const photo = straightened(drawSquare(video, left, top, size, size), COVER_TRIM);
    if (photo) return photo;
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  return plain;
}

/** The viewfinder frame and the margin around it, small enough to look for a sleeve in while the camera runs. */
export function viewToSearch(video: HTMLVideoElement, container: DOMRect): ImageData {
  const { left, top, size } = withMargin(videoSquare(container, { width: video.videoWidth, height: video.videoHeight }));
  return drawSquare(video, left, top, size, SEARCH_SIZE).getImageData(0, 0, SEARCH_SIZE, SEARCH_SIZE);
}

function withMargin(frame: Square) {
  const size = Math.round(frame.size / FRAME_RATIO);
  const margin = (size - frame.size) / 2;
  return { left: frame.left - margin, top: frame.top - margin, size, margin };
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

/** `trim` is how far to pull each corner in, as a share of the way to the middle. */
function straightened(area: CanvasRenderingContext2D, trim = 0): string | null {
  const size = area.canvas.width;
  try {
    const small = drawSquare(area.canvas, 0, 0, size, SEARCH_SIZE);
    const found = findSleeveCorners(small.getImageData(0, 0, SEARCH_SIZE, SEARCH_SIZE), FRAME_RATIO);
    if (!found) return null;

    const scale = size / SEARCH_SIZE;
    // The search reports pixel centres, hence the halves.
    const middle = { x: mean(found.map(({ x }) => x)), y: mean(found.map(({ y }) => y)) };
    const [a, b, c, d] = found.map(({ x, y }) => ({
      x: (x + (middle.x - x) * trim + 0.5) * scale - 0.5,
      y: (y + (middle.y - y) * trim + 0.5) * scale - 0.5,
    }));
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

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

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
