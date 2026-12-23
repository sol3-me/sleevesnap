import { clamp } from './motion';

/** How much of a record sticks out of its sleeve, as a share of the sleeve's width. */
export const VINYL_OUT = 0.42;
const EDGE = 16;
/** Narrower than this, the sleeve opens upwards instead of like a book. */
const BOOK_WIDTH = 760;
const LARGEST_PAGE = 360;

export interface OpenSleeve {
  isStacked: boolean;
  /** The width and height of one page. */
  page: number;
  left: number;
  top: number;
  /** How tall the stage has to be. */
  height: number;
  /** The space on the left for the player. */
  playerRoom: number;
}

/**
 * Where an opened sleeve goes on the stage: right of the player, or in the middle, with its vinyl
 * sticking out, if the record isn't on it.
 * The stage grows from its usual height if it has to.
 */
export function openSleeve(width: number, windowHeight: number, isBesidePlayer: boolean, usualHeight = 0): OpenSleeve {
  const isStacked = width < BOOK_WIDTH;
  const [across, down] = isStacked ? [1, 2] : [2, 1];
  // On a phone, leave room below for the buttons.
  const tallest = isStacked ? clamp(windowHeight - 330, 340, 600) : clamp(windowHeight * 0.62, 340, 760);
  // On the player, the vinyl isn't in the sleeve.
  const wide = isBesidePlayer ? across : across + VINYL_OUT;
  const share = isBesidePlayer ? (isStacked ? 0.64 : 0.68) : 1;
  const page = Math.floor(Math.min(LARGEST_PAGE, (width * share - EDGE) / wide, (width - EDGE * 2) / wide, (tallest - EDGE * 2) / down));
  const left = isBesidePlayer ? width - EDGE - page * across : (width - page * wide) / 2;
  const height = Math.max(usualHeight, page * down + EDGE * 2);
  return { isStacked, page, left, top: (height - page * down) / 2, height, playerRoom: isBesidePlayer ? left : 0 };
}
