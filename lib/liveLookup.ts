import type { Point } from './camera.js';
import { Fingerprint, fingerprintOf, likeness } from './coverFingerprint.js';
import { Corners, findSleeveCorners, Pixels } from './sleeveCorners.js';
import { straighten } from './straighten.js';
import { FRAME_RATIO } from './viewfinder.js';

/** One picture of a sleeve in the collection. A record can have several. */
export interface KnownCover {
  recordId: string;
  fingerprint: Fingerprint;
}

/** What one frame from the camera shows. */
export interface Sighting {
  /** Where the sleeve is, as 0 to 1 across and down the picture searched, or null when no sleeve is clear. */
  corners: Corners | null;
  /** The owned record it looks like, if any. */
  recordId: string | null;
}

/** What to show over the camera. */
export interface LiveView {
  corners: Corners | null;
  albumId: string | null;
  /** True after a good look at a sleeve that wasn't recognised. That doesn't mean it isn't owned. */
  isStranger: boolean;
}

interface Tracking extends LiveView {
  /** The album recognised last, and how many times running. */
  candidate: string | null;
  timesSeen: number;
  /** Frames in a row with a sleeve that wasn't recognised. */
  strange: number;
  /** Frames in a row without a clear sleeve. */
  lost: number;
}

// Measured on 2,440 imitation shop photos of 664 real covers: no unrelated cover passed 0.66, and the only
// albums taken for another shared its artwork, such as a single and its album.
const LIKENESS_NEEDED = 0.7;
const FLAT_SIDE = 120;

/** Looks for a sleeve in a square camera picture whose middle is the viewfinder frame, and for it in the collection. */
export function lookAt(view: Pixels, covers: KnownCover[]): Sighting {
  const corners = findSleeveCorners(view, FRAME_RATIO);
  if (!corners) return { corners: null, recordId: null };
  const seen = fingerprintOf(straighten(view, corners, FLAT_SIDE));
  let recordId: string | null = null;
  let closest = LIKENESS_NEEDED;
  for (const cover of covers) {
    const alike = likeness(seen, cover.fingerprint);
    if (alike >= closest) {
      closest = alike;
      recordId = cover.recordId;
    }
  }
  const share = ({ x, y }: Point): Point => ({ x: (x + 0.5) / view.width, y: (y + 0.5) / view.height });
  return { corners: corners.map(share) as Corners, recordId };
}

const TIMES_TO_BE_SURE = 2;
/** With a different sleeve in view, the old answer has to go quickly, or it would be about the wrong one. */
const STRANGE_FRAMES_TO_CLEAR = 2;
const STRANGE_FRAMES_TO_SAY_SO = 5;
const LOST_FRAMES_TO_HIDE_OUTLINE = 3;
const LOST_FRAMES_TO_CLEAR = 6;

export const NOTHING_IN_VIEW: Tracking = {
  corners: null,
  albumId: null,
  isStranger: false,
  candidate: null,
  timesSeen: 0,
  strange: 0,
  lost: 0,
};

/** Turns frame-by-frame sightings, some of which miss, into a steady answer. */
export function follow(view: Tracking, { corners, albumId }: { corners: Corners | null; albumId: string | null }): Tracking {
  if (!corners) {
    const lost = view.lost + 1;
    if (view === NOTHING_IN_VIEW || lost >= LOST_FRAMES_TO_CLEAR) return NOTHING_IN_VIEW;
    return { ...view, lost, corners: lost < LOST_FRAMES_TO_HIDE_OUTLINE ? view.corners : null };
  }
  if (albumId === null) {
    const strange = view.strange + 1;
    const isCleared = strange >= STRANGE_FRAMES_TO_CLEAR;
    return {
      corners,
      albumId: isCleared ? null : view.albumId,
      isStranger: view.isStranger || strange >= STRANGE_FRAMES_TO_SAY_SO,
      candidate: isCleared ? null : view.candidate,
      timesSeen: isCleared ? 0 : view.timesSeen,
      strange,
      lost: 0,
    };
  }
  const timesSeen = view.candidate === albumId ? view.timesSeen + 1 : 1;
  const isSure = timesSeen >= TIMES_TO_BE_SURE;
  return {
    corners,
    albumId: isSure ? albumId : view.albumId,
    isStranger: !isSure && view.isStranger,
    candidate: albumId,
    timesSeen,
    strange: 0,
    lost: 0,
  };
}
