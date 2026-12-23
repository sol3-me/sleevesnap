import type { ShelfSettings, ShelfTheme } from './settings';

export function themeForGenres(_genres: string[] | undefined): ShelfTheme {
  return 'pop';
}

export function chooseDecorations(
  _spots: string[],
  _genres: Array<string[] | undefined>,
  _settings: Pick<ShelfSettings, 'decorFrom' | 'decorSeed' | 'picks'>,
): Map<string, string> {
  return new Map();
}
