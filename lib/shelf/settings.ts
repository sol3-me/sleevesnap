export type ShelfTheme = 'classical' | 'jazz' | 'living' | 'pop' | 'electronic' | 'metal';
export type VinylKind = 'solid' | 'clear' | 'splatter' | 'marble' | 'half';

export interface VinylLook {
  kind: VinylKind;
  main: string;
  second: string;
}

/** Everything about the shelf that a user can change. Saved to their account. */
export interface ShelfSettings {
  show: boolean;
  /** Hides the player, decorations, gaps and patterns, without forgetting what was picked. */
  justRecords: boolean;
  theme: ShelfTheme;
  wall: string;
  pattern: 'plain' | 'panel' | 'deco' | 'dots' | 'grid' | 'stone';
  wood: 'ply' | 'walnut' | 'mahogany' | 'white' | 'neon' | 'iron';
  /** Where decorations come from. `auto` follows the genres in the collection. */
  decorFrom: 'auto' | ShelfTheme;
  decorations: boolean;
  /** Decorations the user swapped in themselves, by where they stand. */
  picks: Record<string, string>;
  decorSeed: number;
  perShelf: number;
  gaps: 'mix' | 'all' | 'none';
  gapSeed: number;
  dividers: boolean;
  dividersBy: 'artist' | 'decade';
  dividerColour: string;
  leaning: boolean;
  spinning: boolean;
  /** 1 is slowest, 9 fastest. */
  speed: number;
  player: 'classic' | 'modern' | 'suitcase' | 'gramophone' | 'vertical' | 'none';
  sleeve: 'wall' | 'top' | 'off';
  /** The id of the album that's on the player. */
  playing: string | null;
  /** The vinyl's look, by album id. */
  vinyl: Record<string, VinylLook>;
}

export const DEFAULT_SHELF_SETTINGS = {} as ShelfSettings;

export function readShelfSettings(_saved: unknown): ShelfSettings {
  return DEFAULT_SHELF_SETTINGS;
}

export function shownSettings(settings: ShelfSettings): ShelfSettings {
  return settings;
}
