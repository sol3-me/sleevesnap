import type { VinylLook } from '../../types';
import {
  DECORATIONS,
  DIVIDERS,
  GAPS,
  PATTERNS,
  PLAYERS,
  SLEEVE_PLACES,
  SPEEDS,
  THEMES,
  WAYS_TO_BROWSE,
  WOODS,
  type DecorationSet,
  type ShelfTheme,
} from './looks';

/** Everything about the shelf that a user can change. Saved to their account. */
export interface ShelfSettings {
  show: boolean;
  /** Full height, rather than about half. */
  expanded: boolean;
  theme: ShelfTheme;
  wall: string;
  pattern: keyof typeof PATTERNS;
  wood: keyof typeof WOODS;
  /** Where decorations come from. `auto` follows the genres in the collection. */
  decorFrom: 'auto' | DecorationSet;
  /** The gaps they stand in come and go with them. */
  decorations: boolean;
  /** Decorations the user swapped in themselves, by where they stand. */
  picks: Record<string, string>;
  decorSeed: number;
  perShelf: number;
  gaps: keyof typeof GAPS;
  gapSeed: number;
  dividers: boolean;
  dividersBy: keyof typeof DIVIDERS;
  dividerColour: string;
  /** How to get from one part of the shelf to another. */
  browse: keyof typeof WAYS_TO_BROWSE;
  leaning: boolean;
  spinning: boolean;
  /** 1 is slowest, 9 fastest. */
  speed: number;
  player: keyof typeof PLAYERS;
  sleeve: keyof typeof SLEEVE_PLACES;
  /** The id of the record that's on the player. */
  playing: string | null;
}

/** The part of the settings a style decides. */
export function themeLook(theme: ShelfTheme) {
  const { wall, pattern, wood, decorFrom, dividerColour } = THEMES[theme];
  return { theme, wall, pattern, wood, decorFrom, dividerColour };
}

export const DEFAULT_SHELF_SETTINGS: ShelfSettings = {
  ...themeLook('living'),
  show: true,
  expanded: false,
  decorations: true,
  picks: {},
  decorSeed: 3,
  perShelf: 50,
  gaps: 'mix',
  gapSeed: 5,
  dividers: true,
  dividersBy: 'artist',
  browse: 'spines',
  leaning: true,
  spinning: true,
  speed: 5,
  player: 'classic',
  sleeve: 'top',
  playing: null,
};

export const PLAIN_VINYL: VinylLook = { kind: 'solid', main: '#121214', second: '#f4f1ea' };
/** Plain black is saved as nothing at all. */
export const vinylToSave = (look: VinylLook): VinylLook | null =>
  (Object.keys(PLAIN_VINYL) as Array<keyof VinylLook>).every((key) => look[key] === PLAIN_VINYL[key]) ? null : look;
export const PER_SHELF = { min: 20, max: 80, step: 5 };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isColour = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

/** Turns whatever was saved, perhaps by an older version of the app, into usable settings. */
export function readShelfSettings(saved: unknown): ShelfSettings {
  const from = isRecord(saved) ? saved : {};
  const fallback = DEFAULT_SHELF_SETTINGS;
  const oneOf = <Key extends string>(options: Record<Key, unknown>, value: unknown, other: Key): Key =>
    typeof value === 'string' && Object.hasOwn(options, value) ? (value as Key) : other;
  const flag = (value: unknown, other: boolean) => (typeof value === 'boolean' ? value : other);
  const whole = (value: unknown, min: number, max: number, other: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(min, value))) : other;
  const colour = (value: unknown, other: string) => (isColour(value) ? value : other);

  const picks = Object.entries(isRecord(from.picks) ? from.picks : {}).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  );

  return {
    show: flag(from.show, fallback.show),
    expanded: flag(from.expanded, fallback.expanded),
    theme: oneOf(THEMES, from.theme, fallback.theme),
    wall: colour(from.wall, fallback.wall),
    pattern: oneOf(PATTERNS, from.pattern, fallback.pattern),
    wood: oneOf(WOODS, from.wood, fallback.wood),
    decorFrom: oneOf({ auto: true, ...DECORATIONS }, from.decorFrom, fallback.decorFrom),
    decorations: flag(from.decorations, fallback.decorations),
    picks: Object.fromEntries(picks),
    decorSeed: whole(from.decorSeed, 1, 1e6, fallback.decorSeed),
    perShelf: whole(from.perShelf, PER_SHELF.min, PER_SHELF.max, fallback.perShelf),
    gaps: oneOf(GAPS, from.gaps, fallback.gaps),
    gapSeed: whole(from.gapSeed, 1, 1e6, fallback.gapSeed),
    dividers: flag(from.dividers, fallback.dividers),
    dividersBy: oneOf(DIVIDERS, from.dividersBy, fallback.dividersBy),
    dividerColour: colour(from.dividerColour, fallback.dividerColour),
    browse: oneOf(WAYS_TO_BROWSE, from.browse, fallback.browse),
    leaning: flag(from.leaning, fallback.leaning),
    spinning: flag(from.spinning, fallback.spinning),
    speed: whole(from.speed, 1, SPEEDS.length, fallback.speed),
    player: oneOf(PLAYERS, from.player, fallback.player),
    sleeve: oneOf(SLEEVE_PLACES, from.sleeve, fallback.sleeve),
    playing: typeof from.playing === 'string' ? from.playing : null,
  };
}

/** What to draw. A gap with nothing in it would look like a mistake. */
export const shownSettings = (settings: ShelfSettings): ShelfSettings =>
  settings.decorations ? settings : { ...settings, gaps: 'none' };
