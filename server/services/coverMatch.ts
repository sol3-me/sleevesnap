import openCv from '@techstark/opencv-js';
import { Jimp } from 'jimp';
import { userAgent } from '../userAgent.js';

/** An album's official cover, to compare with a photo of a sleeve. */
export interface Cover {
  id: string;
  image: Buffer;
}

type OpenCv = typeof openCv;

// Measured on 200 imitation photos of 664 real covers: at 40 the right cover was found in
// 94 of 100 badly tilted photos and all the straighter ones. The most a cover by someone
// else reached was 27. Only the same band's lettering, or a shared cover, goes past 40.
const LEAST_SHARED_DETAILS = 40;
/** Past any wrong cover measured by a good margin (55 was the most), and reached by about 9 in 10 right ones. */
const UNMISTAKABLE_DETAILS = 80;
/** A cover only counts next to the closest one if it shares at least this much of what that one does. */
const NEXT_TO_BEST = 0.5;

const PICTURE_SIDE = 400;
const DETAILS_PER_PICTURE = 500;
/** How much closer a detail must be to its best counterpart than to the second best. */
const CLEARLY_BEST = 0.78;
/** How far a detail may be from where the sleeve's tilt puts it, in pixels. */
const PLACE_TOLERANCE = 6;

let loading: Promise<{ cv: OpenCv }> | undefined;
/** Loaded on first use, as it takes about 100 MB of memory. */
const loadOpenCv = () =>
  (loading ??= new Promise((resolve) => {
    // Its result has a `then` of its own, so awaiting it directly would never finish.
    void (openCv as unknown as Promise<OpenCv>).then((cv) => resolve({ cv }));
  }));

/** The distinctive details of a picture: where they are, and what each looks like. */
interface Details {
  points: Array<{ x: number; y: number }>;
  looks: openCv.Mat;
}

async function findDetails(cv: OpenCv, picture: Buffer): Promise<Details> {
  const image = await Jimp.fromBuffer(picture);
  image.resize({ w: PICTURE_SIDE, h: PICTURE_SIDE });
  const colour = cv.matFromImageData(image.bitmap as unknown as ImageData);
  const grey = new cv.Mat();
  const everywhere = new cv.Mat();
  const found = new cv.KeyPointVector();
  const looks = new cv.Mat();
  const detector = new cv.ORB(DETAILS_PER_PICTURE);
  try {
    cv.cvtColor(colour, grey, cv.COLOR_RGBA2GRAY);
    detector.detectAndCompute(grey, everywhere, found, looks);
    const points = Array.from({ length: found.size() }, (_, i) => found.get(i).pt);
    return { points, looks };
  } finally {
    for (const used of [colour, grey, everywhere, found, detector]) used.delete();
  }
}

/** How many details both pictures have in the same arrangement, allowing for the sleeve being at an angle. */
function sharedDetails(cv: OpenCv, photo: Details, cover: Details): number {
  // Two counterparts are needed to know that one is clearly the best.
  if (photo.points.length < 2 || cover.points.length < 2) return 0;
  const matcher = new cv.BFMatcher(cv.NORM_HAMMING, false);
  const pairs = new cv.DMatchVectorVector();
  const inPhoto: number[] = [];
  const inCover: number[] = [];
  try {
    matcher.knnMatch(photo.looks, cover.looks, pairs, 2);
    for (let i = 0; i < pairs.size(); i++) {
      const pair = pairs.get(i);
      if (pair.size() === 2) {
        const [best, second] = [pair.get(0), pair.get(1)];
        if (best.distance < CLEARLY_BEST * second.distance) {
          const from = photo.points[best.queryIdx];
          const to = cover.points[best.trainIdx];
          inPhoto.push(from.x, from.y);
          inCover.push(to.x, to.y);
        }
      }
      pair.delete();
    }
  } finally {
    pairs.delete();
    matcher.delete();
  }

  const count = inPhoto.length / 2;
  if (count < LEAST_SHARED_DETAILS) return 0;
  const from = cv.matFromArray(count, 1, cv.CV_32FC2, inPhoto);
  const to = cv.matFromArray(count, 1, cv.CV_32FC2, inCover);
  const inPlace = new cv.Mat();
  const tilt = cv.findHomography(from, to, cv.RANSAC, PLACE_TOLERANCE, inPlace);
  const shared = tilt.empty() ? 0 : cv.countNonZero(inPlace);
  for (const used of [from, to, inPlace, tilt]) used.delete();
  return shared;
}

/** True when no other cover is worth waiting for. */
export const isUnmistakable = (shared: number) => shared >= UNMISTAKABLE_DETAILS;

/** Which covers look like the photo, given how many details each shares with it. In the order given. */
export function coversThatMatch(compared: Array<{ id: string; shared: number }>): string[] {
  const least = Math.max(LEAST_SHARED_DETAILS, NEXT_TO_BEST * Math.max(0, ...compared.map(({ shared }) => shared)));
  return compared.filter(({ shared }) => shared >= least).map(({ id }) => id);
}

/** A photo ready to be compared with covers. Close it when done, as its memory isn't freed by itself. */
export interface ComparableSleeve {
  /** How many details the cover shares with the photo, or null if the cover can't be read. */
  sharedWith(cover: Buffer): Promise<number | null>;
  close(): void;
}

/** Throws if the photo can't be read. */
export async function openSleeve(photo: Buffer): Promise<ComparableSleeve> {
  const { cv } = await loadOpenCv();
  const wanted = await findDetails(cv, photo);
  let isClosed = false;
  return {
    async sharedWith(cover) {
      const details = await findDetails(cv, cover).catch(() => null);
      if (!details) return null;
      try {
        return isClosed ? null : sharedDetails(cv, wanted, details);
      } finally {
        details.looks.delete();
      }
    },
    close() {
      if (!isClosed) wanted.looks.delete();
      isClosed = true;
    },
  };
}

/**
 * The ids of the covers that look like the photo, in the order given. Empty
 * when none clearly do, which doesn't mean the album is something else: the
 * photo may be poor, or the cover a different edition's. Throws if the photo
 * can't be read.
 */
export async function matchingCovers(photo: Buffer, covers: Cover[]): Promise<string[]> {
  const sleeve = await openSleeve(photo);
  try {
    const compared: Array<{ id: string; shared: number }> = [];
    for (const { id, image } of covers) {
      const shared = await sleeve.sharedWith(image);
      if (shared !== null) compared.push({ id, shared });
    }
    return coversThatMatch(compared);
  } finally {
    sleeve.close();
  }
}

/** An album's front cover from the Cover Art Archive, or null if it has none. */
export const fetchCover = (releaseGroupId: string, appName: string, timeoutMs?: number) =>
  fetchFrontCover(`release-group/${releaseGroupId}`, appName, timeoutMs);

/** The front cover of `release-group/<id>` or `release/<id>`, or null if it has none. */
export async function fetchFrontCover(path: string, appName: string, timeoutMs = 8_000): Promise<Buffer | null> {
  const res = await fetch(`https://coverartarchive.org/${path}/front-250`, {
    headers: { 'User-Agent': userAgent(appName) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Cover Art Archive answered ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
