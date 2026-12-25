/** How long a record stays out of the shelf with nobody touching the page. */
export const STEP_BACK_AFTER_SECONDS = 20;

interface ShelfAndUrl {
  /** A record is out of the shelf. */
  isOut: boolean;
  /** The address says one is. */
  isInUrl: boolean;
  /** The address is what just changed, by Back, Forward or a link. */
  hasUrlChanged: boolean;
  /** The page has already been asked to change, and hasn't yet. */
  hasAsked: boolean;
}

/**
 * A record that's out has its own page in the browser's history, so Back
 * returns to the whole shelf. This says what to do when the two disagree:
 * whichever changed last is right.
 */
export function followBack({ isOut, isInUrl, hasUrlChanged, hasAsked }: ShelfAndUrl) {
  if (isOut === isInUrl) return undefined;
  if (hasUrlChanged) return isInUrl ? 'pullOut' : 'stepBack';
  if (hasAsked) return undefined;
  return isOut ? 'addPage' : 'leavePage';
}

const SIGNS_OF_LIFE = ['pointerdown', 'pointermove', 'touchmove', 'wheel', 'scroll', 'keydown'];

/** Calls `then` once nobody has touched the page for a while. Returns a way to call it off. */
export function whenIdle(page: EventTarget, seconds: number, then: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    for (const type of SIGNS_OF_LIFE) page.removeEventListener(type, wait, { capture: true });
  };
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      stop();
      then();
    }, seconds * 1000);
  };
  // Scrolling doesn't bubble, so these listen on the way down.
  for (const type of SIGNS_OF_LIFE) page.addEventListener(type, wait, { capture: true, passive: true });
  wait();
  return stop;
}
