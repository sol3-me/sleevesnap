/** Where something is, measured from where it lands. */
export interface Place {
  x: number;
  y: number;
  /** How many times bigger than where it lands. */
  scale: number;
}

type Square = Pick<DOMRect, 'left' | 'top' | 'width'>;

export const placeFrom = (from: Square, to: Square): Place => ({
  x: from.left - to.left,
  y: from.top - to.top,
  scale: from.width / to.width,
});

const LOOK_EVERY_MS = 110;
/** After this many looks it stops waiting. */
const MOST_LOOKS = 14;
/** The shelf eases to a stop, and waiting for the very end of that feels slow. */
const CLOSE_ENOUGH_PX = 16;

const isSamePlace = (a: Place, b: Place) =>
  Math.abs(a.x - b.x) < CLOSE_ENOUGH_PX && Math.abs(a.y - b.y) < CLOSE_ENOUGH_PX && Math.abs(a.scale - b.scale) < 0.1;

/**
 * Calls `then` once, when `find` gives nearly the same place twice in a row, or with
 * whatever it last gave if that takes too long. While
 * `isHeld` it only watches. Returns a way to call it off.
 */
export function whenStill(find: () => Place | undefined, then: (place?: Place) => void, isHeld = () => false): () => void {
  let last: Place | undefined;
  let looks = 0;
  const timer = setInterval(() => {
    const place = find();
    const isStill = place && last && isSamePlace(place, last);
    last = place;
    // Being held at a record isn't choosing it yet.
    if (isHeld()) {
      looks = 0;
      return;
    }
    looks += 1;
    if (!isStill && looks < MOST_LOOKS) return;
    clearInterval(timer);
    then(place);
  }, LOOK_EVERY_MS);
  return () => clearInterval(timer);
}
