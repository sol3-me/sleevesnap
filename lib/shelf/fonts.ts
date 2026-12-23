import type { ShelfTheme } from './looks';
import { THEMES } from './looks';

// Only fetched when a style that uses them is on screen.
const FONT_FILES: Partial<Record<ShelfTheme, () => Promise<unknown>>> = {
  classical: () => import('@fontsource/playfair-display/latin-700.css'),
  jazz: () => import('@fontsource/limelight/latin-400.css'),
  pop: () => import('@fontsource/fredoka/latin-600.css'),
  electronic: () => import('@fontsource/orbitron/latin-700.css'),
  metal: () => import('@fontsource/metal-mania/latin-400.css'),
};

/** Resolves once the style's font can be drawn. Failing only means a plainer font. */
export async function loadThemeFont(theme: ShelfTheme): Promise<void> {
  try {
    await FONT_FILES[theme]?.();
    await document.fonts.load(`700 25px "${THEMES[theme].font}"`);
  } catch {
    // The canvas falls back to Inter.
  }
}

export const themeFont = (theme: ShelfTheme) => `"${THEMES[theme].font}","Inter Variable",sans-serif`;
