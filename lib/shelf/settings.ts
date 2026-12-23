import {
  DECORATIONS,
  DIVIDERS,
  GAPS,
  PATTERNS,
  PLAYERS,
  SLEEVE_PLACES,
  SPEEDS,
  THEMES,
  VINYL_KINDS,
  WOODS,
  type DecorationSet,
  type ShelfTheme,
  type VinylKind,
} from './looks';

export interface VinylLook {
  kind: VinylKind;
  main: string;
  /** Only used by the two-colour kinds. */
  second: string;
}

/** Everything about the shelf that a user can change. Saved to their account. */
export interface ShelfSettings {
  show: boolean;
  /** Hides the player, decorations, gaps and patterns, without forgetting what was picked. */
  justRecords: boolean;
  theme: ShelfTheme;
  wall: string;
  pattern: keyof typeof PATTERNS;
  wood: keyof typeof WOODS;
  /** Where decorations come from. `auto` follows the genres in the collection. */
  decorFrom: 'auto' | DecorationSet;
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
  leaning: boolean;
  spinning: boolean;
  /** 1 is slowest, 9 fastest. */
  speed: number;
  player: keyof typeof PLAYERS;
  sleeve: keyof typeof SLEEVE_PLACES;
  /** The id of the album that's on the player. */
  playing: string | null;
  /** The vinyl's look, by album id. */
  vinyl: Record<string, VinylLook>;
}

/** The part of the settings a style decides. */
export function themeLook(theme: ShelfTheme) {
  const { wall, pattern, wood, decorFrom, dividerColour } = THEMES[theme];
  return { theme, wall, pattern, wood, decorFrom, dividerColour };
}

export const DEFAULT_SHELF_SETTINGS: ShelfSettings = {
  ...themeLook('living'),
  show: true,
  justRecords: false,
  decorations: true,
  picks: {},
  decorSeed: 3,
  perShelf: 50,
  gaps: 'mix',
  gapSeed: 5,
  dividers: true,
  dividersBy: 'artist',
  leaning: true,
  spinning: true,
  speed: 5,
  player: 'classic',
  sleeve: 'wall',
  playing: null,
  vinyl: {},
};

export const PLAIN_VINYL: VinylLook = { kind: 'solid', main: '#121214', second: '#f4f1ea' };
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
  const vinyl = Object.entries(isRecord(from.vinyl) ? from.vinyl : {}).filter(
    (entry): entry is [string, VinylLook] =>
      isRecord(entry[1]) &&
      Object.hasOwn(VINYL_KINDS, String(entry[1].kind)) &&
      isColour(entry[1].main) &&
      isColour(entry[1].second),
  );

  return {
    show: flag(from.show, fallback.show),
    justRecords: flag(from.justRecords, fallback.justRecords),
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
    leaning: flag(from.leaning, fallback.leaning),
    spinning: flag(from.spinning, fallback.spinning),
    speed: whole(from.speed, 1, SPEEDS.length, fallback.speed),
    player: oneOf(PLAYERS, from.player, fallback.player),
    sleeve: oneOf(SLEEVE_PLACES, from.sleeve, fallback.sleeve),
    playing: typeof from.playing === 'string' ? from.playing : null,
    vinyl: Object.fromEntries(vinyl),
  };
}

/** What to draw: "Just the records" overrides the extras. */
export function shownSettings(settings: ShelfSettings): ShelfSettings {
  if (!settings.justRecords) return settings;
  return {
    ...settings,
    decorations: false,
    gaps: 'none',
    player: 'none',
    pattern: 'plain',
    leaning: false,
    spinning: false,
    playing: null,
  };
}
