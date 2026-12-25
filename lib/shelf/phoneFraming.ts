import { SLEEVE } from './bookcase';
import { clamp } from './motion';

/** Where a phone puts the shelf you're on and the record that's out of it, in shelf units. */
export function phoneFraming(tall: number) {
  // How much of the view is above and below the bottom of the shelf.
  const below = Math.max(44, tall * 0.3 - 78);
  const above = tall - below;
  const size = clamp((above - SLEEVE - 46) / SLEEVE, 0.85, 1.4);
  // Held up above its shelf, so every spine stays in reach of a thumb.
  const lift = Math.min(SLEEVE + 28, above - 8 - SLEEVE * size);
  return { above, below, size, lift };
}
