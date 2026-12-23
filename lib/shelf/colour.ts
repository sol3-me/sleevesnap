export interface CoverColours {
  /** The most common colour on the sleeve. */
  main: string;
  /** One that stands out against it. */
  accent: string;
}

type Rgb = [number, number, number];

const fromHex = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const toHex = (rgb: number[]) =>
  `#${rgb.map((value) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')).join('')}`;
const brightness = ([red, green, blue]: Rgb) => red * 0.3 + green * 0.59 + blue * 0.11;

export const isLight = (hex: string): boolean => brightness(fromHex(hex)) > 140;
export const shade = (hex: string, by: number): string => toHex(fromHex(hex).map((value) => value * by));
export const inkOn = (hex: string): string => (isLight(hex) ? '#16161a' : '#ffffff');

/** Reads RGBA pixels, as from a canvas. */
export function coverColours(pixels: Uint8ClampedArray): CoverColours {
  const groups = new Map<number, { count: number; sum: Rgb }>();
  for (let at = 0; at < pixels.length; at += 4) {
    const rgb: Rgb = [pixels[at], pixels[at + 1], pixels[at + 2]];
    // Similar shades count as one colour.
    const key = ((rgb[0] >> 4) << 8) | ((rgb[1] >> 4) << 4) | (rgb[2] >> 4);
    const group = groups.get(key) ?? { count: 0, sum: [0, 0, 0] as Rgb };
    group.count++;
    rgb.forEach((value, index) => (group.sum[index] += value));
    groups.set(key, group);
  }

  const colours = [...groups.values()]
    .map(({ count, sum }) => ({ count, rgb: sum.map((value) => value / count) as Rgb }))
    .sort((a, b) => b.count - a.count);
  if (colours.length === 0) return { main: '#33333c', accent: '#ffffff' };

  const main = colours[0].rgb;
  const distance = (rgb: Rgb) => Math.hypot(...rgb.map((value, index) => value - main[index]));
  const score = ({ count, rgb }: (typeof colours)[number]) => Math.sqrt(count) * distance(rgb);
  const accent = colours.filter(({ rgb }) => distance(rgb) > 90).sort((a, b) => score(b) - score(a))[0];
  return { main: toHex(main), accent: accent ? toHex(accent.rgb) : inkOn(toHex(main)) };
}
