import type { VinylLook } from '../../types';

/** What can be picked for the shelf, and what each choice is called. */

export const WOODS = {
  ply: { name: 'Plywood', main: '#c9ab87', light: '#e6d2b4', dark: '#8d694d' },
  walnut: { name: 'Walnut', main: '#6b4226', light: '#8f5d39', dark: '#452612' },
  mahogany: { name: 'Mahogany', main: '#7a2e1d', light: '#a34a31', dark: '#4a160c' },
  white: { name: 'White gloss', main: '#f4f1f6', light: '#ffffff', dark: '#cfc8d8' },
  neon: { name: 'Black with neon', main: '#1d1a33', light: '#00e5ff', dark: '#0d0b1a' },
  iron: { name: 'Iron', main: '#3a3739', light: '#6a6568', dark: '#191718' },
} as const;

export const PATTERNS = { plain: 'Plain', panel: 'Panelled', deco: 'Art deco', dots: 'Dots', grid: 'Grid', stone: 'Stone' } as const;

export const DECORATIONS = {
  living: { name: 'Living room', items: ['plant', 'frame', 'books', 'globe', 'cat', 'lamp'] },
  classical: { name: 'Concert hall', items: ['bust', 'violin', 'candles', 'metronome', 'harp', 'piano'] },
  jazz: { name: 'Jazz club', items: ['sax', 'lamp', 'mic', 'cocktail', 'trumpet', 'bongos'] },
  rock: { name: 'Rehearsal room', items: ['amp', 'guitar', 'mic', 'speaker', 'drums', 'headphones'] },
  pop: { name: 'Disco', items: ['disco', 'boombox', 'heart', 'star', 'skate', 'jukebox'] },
  electronic: { name: 'Synth lab', items: ['synth', 'lava', 'speaker', 'robot', 'arcade', 'computer'] },
  metal: { name: 'Backstage', items: ['amp', 'skull', 'guitar', 'wax', 'helmet', 'sword'] },
} as const;

/** A style only sets starting points: every part can be mixed with any other. */
export const THEMES = {
  living: { name: 'Your living room', font: 'Inter Variable', wall: '#a9dad4', pattern: 'plain', wood: 'ply', decorFrom: 'auto', dividerColour: '#17171a' },
  classical: { name: 'Classical', font: 'Playfair Display', wall: '#d5dcc6', pattern: 'panel', wood: 'walnut', decorFrom: 'classical', dividerColour: '#efe3c8' },
  jazz: { name: 'Jazz and soul', font: 'Limelight', wall: '#f0d9a8', pattern: 'deco', wood: 'mahogany', decorFrom: 'jazz', dividerColour: '#1f1a17' },
  pop: { name: 'Pop', font: 'Fredoka', wall: '#ffc9de', pattern: 'dots', wood: 'white', decorFrom: 'pop', dividerColour: '#7b5cff' },
  electronic: { name: 'Electronic', font: 'Orbitron', wall: '#cbc6f7', pattern: 'grid', wood: 'neon', decorFrom: 'electronic', dividerColour: '#1d1a33' },
  metal: { name: 'Heavy metal', font: 'Metal Mania', wall: '#b5b0b0', pattern: 'stone', wood: 'iron', decorFrom: 'metal', dividerColour: '#8c1515' },
} as const;

export const PLAYERS = {
  classic: 'Classic hi-fi',
  modern: 'Modern',
  retro: 'Retro suitcase',
  gramophone: 'Gramophone',
  vertical: 'Vertical',
  pocket: 'Pocket',
} as const;

export const SLEEVE_PLACES = { wall: 'On the wall', top: 'Beside the player', off: "Don't show it" } as const;
export const GAPS = { mix: 'Some shelves', all: 'Every shelf', none: 'None' } as const;
export const DIVIDERS = { artist: 'Artist', decade: 'Decade' } as const;
export const WAYS_TO_BROWSE = { spines: 'Strip of spines', tabs: 'Divider tabs' } as const;
export const VINYL_KINDS = { solid: 'Solid', clear: 'See-through', splatter: 'Splatter', marble: 'Marble', half: 'Half and half' } as const satisfies Record<VinylLook['kind'], string>;
export const SPEEDS = ['Very slow', 'Slow', 'Relaxed', 'Gentle', 'Balanced', 'Brisk', 'Quick', 'Fast', 'Very fast'] as const;

export const WALL_COLOURS = ['#a9dad4', '#d5dcc6', '#f0d9a8', '#ffc9de', '#cbc6f7', '#b5b0b0', '#f3efe6', '#e08c6a', '#5f8fb0', '#7b2d36', '#2b2a31'];
export const DIVIDER_COLOURS = ['#17171a', '#efe3c8', '#8c1515', '#7b5cff', '#1f6f78', '#ff6b6b'];
export const VINYL_COLOURS = ['#121214', '#f4f1ea', '#d7263d', '#ff7a1a', '#ffd23f', '#2fa35a', '#1fb5c9', '#2b59c3', '#7b3fbf', '#ff7eb6', '#d4a43a', '#8a5a3a'];

export type ShelfTheme = keyof typeof THEMES;
export type DecorationSet = keyof typeof DECORATIONS;
