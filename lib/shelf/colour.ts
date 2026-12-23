export interface CoverColours {
  main: string;
  accent: string;
}

export const isLight = (_hex: string): boolean => false;

export function coverColours(_pixels: Uint8ClampedArray): CoverColours {
  return { main: '#000000', accent: '#000000' };
}
