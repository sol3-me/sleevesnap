import type { Point } from './camera';

/** Clockwise from the top left. */
export type Corners = [Point, Point, Point, Point];

/** Same shape as the browser's ImageData, so tests don't need a browser. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** A brightness step this big (of 255) counts as a full-strength edge. */
const STRONG_EDGE = 28;
/** How far inside the frame an edge may be, as a share of the image. */
const REACH = 0.24;
/** The most one edge may slope, as a share of the image. */
const MAX_SLOPE = 0.22;
const SAMPLES = 48;
const LINES_PER_SIDE = 8;
/** A typical phone's main camera, measured in widths of the photographed square. */
const FOCAL_LENGTH = 1.35;
const MAX_SQUARE_ERROR = 0.25;
/** The weakest of the four edges must be at least this complete. */
const MIN_EDGE = 0.55;
/** How clearly the best answer must beat the next different one. */
const MIN_LEAD = 0.1;

type EdgeMap = Float32Array;

interface Candidate {
  corners: Corners;
  weakestEdge: number;
  score: number;
}

/**
 * Finds the sleeve in a square photo whose viewfinder frame filled the middle
 * `frameShare` of it. The user has already lined the sleeve up, so each edge is
 * near one side of the frame: try every line there, then keep the four that
 * look most like a square sleeve. Returns null unless one answer clearly wins,
 * because a wrong crop is worse than none.
 */
export function findSleeveCorners(image: Pixels, frameShare: number): Corners | null {
  const n = image.width;
  const { across, down } = edgeMaps(image);
  const start = ((1 - frameShare) / 2) * n;
  const end = n - start;

  // Lines are written as how far in from their side they are at each end.
  const linesNear = (map: EdgeMap, place: (inset: number, along: number) => Point): [Point, Point][] => {
    const found: { a: number; b: number; strength: number }[] = [];
    const deepest = start + REACH * n;
    for (let a = 3; a < deepest; a++) {
      for (let b = 3; b < deepest; b++) {
        if (Math.abs(a - b) > MAX_SLOPE * n) continue;
        found.push({ a, b, strength: edgeAlong(map, n, place(a, start), place(b, end), 0.12) });
      }
    }
    found.sort((p, q) => q.strength - p.strength);
    const kept: typeof found = [];
    for (const line of found) {
      if (kept.every((k) => Math.max(Math.abs(k.a - line.a), Math.abs(k.b - line.b)) > 4)) kept.push(line);
      if (kept.length === LINES_PER_SIDE) break;
    }
    return kept.map(({ a, b }) => [place(a, start), place(b, end)]);
  };

  const far = n - 1;
  const tops = linesNear(down, (inset, along) => ({ x: along, y: inset }));
  const bottoms = linesNear(down, (inset, along) => ({ x: along, y: far - inset }));
  const lefts = linesNear(across, (inset, along) => ({ x: inset, y: along }));
  const rights = linesNear(across, (inset, along) => ({ x: far - inset, y: along }));

  const candidates: Candidate[] = [];
  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const left of lefts) {
        for (const right of rights) {
          const corners: Corners = [crossing(top, left), crossing(top, right), crossing(bottom, right), crossing(bottom, left)];
          const squareError = squareErrorOf(corners, n);
          if (!(squareError <= MAX_SQUARE_ERROR)) continue;
          candidates.push(rate(corners, squareError, across, down, n, frameShare));
        }
      }
    }
  }
  if (candidates.length === 0) return null;

  const best = candidates.reduce((a, b) => (b.score > a.score ? b : a));
  const isDifferent = ({ corners }: Candidate) => corners.some((c, i) => distance(c, best.corners[i]!) > n * 0.045);
  const nextBest = Math.max(...candidates.filter(isDifferent).map((c) => c.score), -Infinity);
  return best.weakestEdge >= MIN_EDGE && best.score - nextBest >= MIN_LEAD ? best.corners : null;
}

function rate(corners: Corners, squareError: number, across: EdgeMap, down: EdgeMap, n: number, frameShare: number): Candidate {
  const sides = corners.map((from, i) => ({ from, to: corners[(i + 1) % 4]!, map: i % 2 === 0 ? down : across }));
  const edges = sides.map(({ from, to, map }) => edgeAlong(map, n, from, to, 0.03));
  // A sleeve's edges stop at its corners. A table edge or a neighbouring sleeve's carries on.
  const overrun = mean(sides.map(({ from, to, map }) => edgeBeyond(map, n, from, to)));
  const size = mean(sides.map(({ from, to }) => distance(from, to))) / (n * frameShare);
  const weakestEdge = Math.min(...edges);
  // Preferring bigger answers avoids settling for a border printed inside the artwork.
  return { corners, weakestEdge, score: mean(edges) + weakestEdge - 0.3 * overrun + 0.3 * size - 1.5 * squareError };
}

/** Edge strength, 0 to 1, at every pixel: `across` for upright edges, `down` for level ones. */
function edgeMaps({ width: n, data }: Pixels): { across: EdgeMap; down: EdgeMap } {
  const across = new Float32Array(n * n);
  const down = new Float32Array(n * n);
  const channels = [0, 1, 2].map((offset) => blurred(data, n, offset));
  for (let y = 3; y < n - 3; y++) {
    for (let x = 3; x < n - 3; x++) {
      const i = y * n + x;
      let dx = 0;
      let dy = 0;
      for (const channel of channels) {
        dx = Math.max(dx, Math.abs(channel[i + 2]! - channel[i - 2]!));
        dy = Math.max(dy, Math.abs(channel[i + 2 * n]! - channel[i - 2 * n]!));
      }
      if (dx > dy * 0.7) across[i] = Math.min(dx / STRONG_EDGE, 1);
      if (dy > dx * 0.7) down[i] = Math.min(dy / STRONG_EDGE, 1);
    }
  }
  return { across, down };
}

function blurred(data: Uint8ClampedArray, n: number, offset: number): Float32Array {
  const out = new Float32Array(n * n);
  const at = (i: number) => data[i * 4 + offset]!;
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      const i = y * n + x;
      const diagonal = at(i - n - 1) + at(i - n + 1) + at(i + n - 1) + at(i + n + 1);
      const adjacent = at(i - n) + at(i + n) + at(i - 1) + at(i + 1);
      out[i] = (diagonal + 2 * adjacent + 4 * at(i)) / 16;
    }
  }
  return out;
}

const strengthAt = (map: EdgeMap, n: number, x: number, y: number) => {
  const column = Math.round(x);
  const row = Math.round(y);
  return column < 0 || row < 0 || column >= n || row >= n ? 0 : map[row * n + column]!;
};

/** Average edge strength between two points, leaving out `trim` of the length at each end. */
function edgeAlong(map: EdgeMap, n: number, from: Point, to: Point, trim: number): number {
  let total = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const t = trim + ((1 - 2 * trim) * i) / (SAMPLES - 1);
    total += strengthAt(map, n, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
  }
  return total / SAMPLES;
}

/** Average edge strength just past both ends of a side. */
function edgeBeyond(map: EdgeMap, n: number, from: Point, to: Point): number {
  const strengths: number[] = [];
  const length = distance(from, to);
  for (const [end, other] of [[from, to], [to, from]] as const) {
    for (let step = 5; step <= 16; step++) {
      const x = end.x + ((end.x - other.x) * step) / length;
      const y = end.y + ((end.y - other.y) * step) / length;
      if (x >= 3 && y >= 3 && x <= n - 4 && y <= n - 4) strengths.push(strengthAt(map, n, x, y));
    }
  }
  return strengths.length > 0 ? mean(strengths) : 0;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function crossing([p, q]: [Point, Point], [r, s]: [Point, Point]): Point {
  const divisor = (p.x - q.x) * (r.y - s.y) - (p.y - q.y) * (r.x - s.x);
  const a = p.x * q.y - p.y * q.x;
  const b = r.x * s.y - r.y * s.x;
  return {
    x: (a * (r.x - s.x) - (p.x - q.x) * b) / divisor,
    y: (a * (r.y - s.y) - (p.y - q.y) * b) / divisor,
  };
}

/**
 * How far these corners are from a photo of a true square, 0 being exact.
 * Works back to the sleeve's two sides in 3D, which must be equally long and
 * at right angles.
 */
function squareErrorOf(corners: Corners, n: number): number {
  const [a, b, c, d] = corners.map(({ x, y }) => ({ x: (x / n - 0.5) / FOCAL_LENGTH, y: (y / n - 0.5) / FOCAL_LENGTH })) as Corners;
  const [g, h] = perspectiveOf([a, b, c, d]);
  const top = [b.x - a.x + g * b.x, b.y - a.y + g * b.y, g] as const;
  const left = [d.x - a.x + h * d.x, d.y - a.y + h * d.y, h] as const;
  const topLength = Math.hypot(...top);
  const leftLength = Math.hypot(...left);
  const cosine = (top[0] * left[0] + top[1] * left[1] + top[2] * left[2]) / (topLength * leftLength);
  return Math.abs(cosine) + Math.abs(Math.log(topLength / leftLength));
}

/** How quickly the sleeve recedes along its top and left edges; both 0 when it's face on. */
export function perspectiveOf([a, b, c, d]: Corners): [number, number] {
  const sumX = a.x - b.x + c.x - d.x;
  const sumY = a.y - b.y + c.y - d.y;
  const x1 = b.x - c.x;
  const x2 = d.x - c.x;
  const y1 = b.y - c.y;
  const y2 = d.y - c.y;
  const divisor = x1 * y2 - x2 * y1;
  return [(sumX * y2 - x2 * sumY) / divisor, (x1 * sumY - sumX * y1) / divisor];
}
