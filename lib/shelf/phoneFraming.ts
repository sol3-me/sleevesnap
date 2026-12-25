import { SLEEVE } from './bookcase';
import { clamp, mix } from './motion';

/** Where a phone puts the shelf you're on and the record that's out of it, in shelf units. */
export function phoneFraming(tall: number) {
  // How much of the view is above and below the bottom of the shelf.
  const below = Math.max(44, tall * 0.3 - 78);
  const above = tall - below;
  const size = clamp((above - SLEEVE - 46) / SLEEVE, 0.85, 1.4);
  // Held up above its shelf if there's room, so every spine stays in reach of a thumb. Otherwise it would
  // only be squeezed against the top, so it goes in the middle.
  const held = Math.min(SLEEVE + 28, above - 8 - SLEEVE * size);
  const centred = above - (tall + SLEEVE * size) / 2;
  const lift = mix(centred, held, clamp((held - 160) / (SLEEVE - 160), 0, 1));
  return { above, below, size, lift };
}
