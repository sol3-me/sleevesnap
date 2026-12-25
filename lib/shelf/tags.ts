import { SPINE } from './bookcase';

/** Fits in front of one record, so a group of one needs no smaller tag. */
const NARROWEST = SPINE - 1;
const FONT = 14;
/** On either side of the text. */
const PADDING = 1;

/**
 * How wide every tag is, and how big its letters are. `widest` is the width of
 * the longest text on any of them, as a share of the font size. Letters
 * all fit the narrowest tag. Longer text, such as decades, gets a wider one.
 */
export function tagSize(widest: number): { wide: number; font: number } {
  const isLetter = widest < 1.3;
  if (isLetter) return { wide: NARROWEST, font: Math.min(FONT, (NARROWEST - PADDING * 2) / widest) };
  return { wide: Math.ceil(widest * FONT) + PADDING * 6, font: FONT };
}

/** Where tags of one width hang between `start` and `end`. Ones that would overlap move along, as little as they can. */
export function spaceTags(wanted: number[], wide: number, start: number, end: number): number[] {
  const step = wide + 1;
  const placed: number[] = [];
  for (const at of wanted) placed.push(Math.max(at, start, (placed.at(-1) ?? -Infinity) + step));
  let limit = end - wide;
  for (let index = placed.length - 1; index >= 0; index--) {
    placed[index] = Math.min(placed[index], limit);
    limit = placed[index] - step;
  }
  return placed;
}
