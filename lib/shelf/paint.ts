import { ORNAMENTS, PLAYER_ART } from './artwork';
import { SLEEVE, SPINE } from './bookcase';
import { inkOn, isLight, type CoverColours } from './colour';
import { WOODS } from './looks';
import { seededRandom } from './random';
import type { VinylLook } from '../../types';
import type { ShelfSettings } from './settings';

export type Picture = ImageBitmap | HTMLCanvasElement | OffscreenCanvas;
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const FULL_CIRCLE = Math.PI * 2;

/**
 * Paints a picture once and keeps it as a fixed bitmap. Drawing from an
 * ordinary canvas can send it to the graphics chip again every time, which
 * made frames about seven times slower.
 */
export function paintOnce(width: number, height: number, paint: (context: Context) => void): Picture {
  const [w, h] = [Math.ceil(width), Math.ceil(height)];
  const canvas =
    typeof OffscreenCanvas === 'undefined'
      ? Object.assign(document.createElement('canvas'), { width: w, height: h })
      : new OffscreenCanvas(w, h);
  paint(canvas.getContext('2d') as Context);
  return 'transferToImageBitmap' in canvas ? canvas.transferToImageBitmap() : canvas;
}

/** Keeps the most recently used pictures and lets go of the rest. */
export class PictureCache {
  private readonly pictures = new Map<string, Picture>();
  constructor(private readonly limit: number) {}

  get(key: string, make: () => Picture): Picture {
    const picture = this.pictures.get(key) ?? make();
    this.pictures.delete(key);
    this.pictures.set(key, picture);
    if (this.pictures.size > this.limit) this.pictures.delete(this.pictures.keys().next().value as string);
    return picture;
  }

  peek(key: string): Picture | undefined {
    return this.pictures.get(key);
  }

  clear(): void {
    this.pictures.clear();
  }
}

// ---- The room

const WALL_PATTERNS: Record<ShelfSettings['pattern'], () => Picture> = {
  plain: () => paintOnce(8, 8, () => {}),
  panel: () =>
    paintOnce(240, 420, (c) => {
      const frames: Array<[string, number, number]> = [['#0000002b', 4, 24], ['#ffffff66', 3, 29], ['#0002', 2, 42]];
      for (const [colour, line, inset] of frames) {
        c.strokeStyle = colour;
        c.lineWidth = line;
        c.strokeRect(inset, inset, 240 - inset * 2, 420 - inset * 2);
      }
    }),
  deco: () =>
    paintOnce(120, 60, (c) => {
      c.strokeStyle = '#8a5a1e5e';
      c.lineWidth = 2.5;
      for (const [x, y] of [[60, 60], [0, 30], [120, 30], [60, 0], [0, 90], [120, 90]]) {
        for (let radius = 12; radius <= 60; radius += 16) {
          c.beginPath();
          c.arc(x, y, radius, Math.PI, 0);
          c.stroke();
        }
      }
    }),
  dots: () =>
    paintOnce(64, 64, (c) => {
      c.fillStyle = '#ffffff8c';
      for (const at of [16, 48]) circle(c, at, at, 9);
    }),
  grid: () =>
    paintOnce(70, 70, (c) => {
      c.strokeStyle = '#ff4fd866';
      c.lineWidth = 2;
      c.strokeRect(0, 0, 70, 70);
      c.strokeStyle = '#00b8d466';
      c.beginPath();
      c.moveTo(35, 0);
      c.lineTo(35, 70);
      c.stroke();
    }),
  stone: () =>
    paintOnce(240, 120, (c) => {
      const random = seededRandom(7);
      for (let row = 0; row < 2; row++) {
        for (let column = -1; column < 3; column++) {
          const [x, y] = [column * 80 + row * 40, row * 60];
          c.fillStyle = `rgba(${random() > 0.5 ? '255,255,255' : '0,0,0'},${0.05 + random() * 0.1})`;
          c.fillRect(x + 2, y + 2, 76, 56);
          c.strokeStyle = '#00000045';
          c.lineWidth = 3;
          c.strokeRect(x, y, 80, 60);
        }
      }
    }),
};

function circle(c: Context, x: number, y: number, radius: number) {
  c.beginPath();
  c.arc(x, y, radius, 0, FULL_CIRCLE);
  c.fill();
}

function paintBoard(c: Context, wood: ShelfSettings['wood']) {
  const { main, light, dark } = WOODS[wood];
  const stripe = (colour: string, y: number, height: number) => {
    c.fillStyle = colour;
    c.fillRect(0, y, 96, height);
  };
  stripe(main, 0, 24);
  if (wood === 'ply') {
    for (let y = 0; y < 24; y += 6) {
      stripe(light, y, 2);
      stripe(dark, y + 4, 1.4);
    }
    return;
  }
  if (wood === 'walnut' || wood === 'mahogany') {
    const random = seededRandom(11);
    for (let line = 0; line < 9; line++) stripe(line % 2 ? `${light}66` : `${dark}88`, random() * 24, 1 + random() * 1.6);
    stripe(light, 0, 2);
    stripe(dark, 22, 2);
    return;
  }
  stripe(light, 0, 3);
  stripe(dark, 21, 3);
  if (wood === 'iron') {
    c.fillStyle = dark;
    circle(c, 48, 13, 5);
    c.fillStyle = light;
    circle(c, 47, 12, 3.4);
  }
}

export interface RoomPaint {
  wall: CanvasPattern;
  board: CanvasPattern;
  post: CanvasPattern;
}

export function paintRoom(context: CanvasRenderingContext2D, { pattern, wood }: ShelfSettings): RoomPaint {
  const board = paintOnce(96, 24, (c) => paintBoard(c, wood));
  const post = paintOnce(26, 96, (c) => {
    c.rotate(Math.PI / 2);
    c.drawImage(board, 0, -25, 96, 26);
  });
  const repeat = (picture: Picture) => context.createPattern(picture, 'repeat') as CanvasPattern;
  return { wall: repeat(WALL_PATTERNS[pattern]()), board: repeat(board), post: repeat(post) };
}

// ---- Records

/** `scale` is pixels per shelf unit. */
export function paintSpine(text: string, colour: string, scale: number, fontSize: number): Picture {
  return paintOnce(SPINE * scale, SLEEVE * scale, (c) => {
    c.scale(scale, scale);
    c.fillStyle = colour;
    c.fillRect(0, 0, SPINE, SLEEVE);
    c.fillStyle = '#ffffff38';
    c.fillRect(0, 0, 2.5, SLEEVE);
    c.fillStyle = '#00000048';
    c.fillRect(SPINE - 3, 0, 3, SLEEVE);
    c.textBaseline = 'middle';
    c.translate(SPINE / 2, 9);
    c.rotate(Math.PI / 2);
    c.fillStyle = inkOn(colour);
    c.font = `600 ${fontSize}px "Inter Variable",sans-serif`;
    c.fillText(shorten(c, text, (SLEEVE - 16) * 1.2), 0, 0, SLEEVE - 16);
  });
}

/** Long names are cut short, not squashed until they can't be read. */
function shorten(c: Context, text: string, width: number): string {
  if (c.measureText(text).width <= width) return text;
  let length = text.length;
  while (length > 1 && c.measureText(`${text.slice(0, length)}…`).width > width) length--;
  return `${text.slice(0, length).trimEnd()}…`;
}

export const COVER_PIXELS = 480;

/** Stands in for a sleeve until its artwork arrives, or for good if there isn't any. */
export function paintPlainCover(title: string, artist: string, { main, accent }: CoverColours): Picture {
  return paintOnce(COVER_PIXELS, COVER_PIXELS, (c) => {
    c.fillStyle = main;
    c.fillRect(0, 0, COVER_PIXELS, COVER_PIXELS);
    c.fillStyle = accent;
    c.fillRect(36, 400, 90, 10);
    c.fillStyle = inkOn(main);
    c.font = '700 40px "Inter Variable",sans-serif';
    c.fillText(shorten(c, title, 408), 36, 84);
    c.font = '500 27px "Inter Variable",sans-serif';
    c.fillText(shorten(c, artist, 408), 36, 128);
  });
}

const VINYL_PIXELS = 420;

export function paintVinyl({ kind, main, second }: VinylLook, label: CoverColours): Picture {
  return paintOnce(VINYL_PIXELS, VINYL_PIXELS, (c) => {
    const radius = 208;
    const random = seededRandom(97);
    c.translate(210, 210);
    c.save();
    c.beginPath();
    c.arc(0, 0, radius, 0, FULL_CIRCLE);
    c.clip();
    c.globalAlpha = kind === 'clear' ? 0.5 : 1;
    c.fillStyle = main;
    c.fillRect(-radius, -radius, radius * 2, radius * 2);
    c.globalAlpha = 1;
    if (kind === 'half') {
      c.fillStyle = second;
      c.fillRect(0, -radius, radius, radius * 2);
    }
    if (kind === 'splatter') {
      c.fillStyle = second;
      for (let drop = 0; drop < 190; drop++) {
        const size = 1.5 + random() ** 4 * 17;
        c.save();
        c.rotate(random() * FULL_CIRCLE);
        c.beginPath();
        c.ellipse(Math.sqrt(random()) * radius, 0, size * (1 + random() * 2.4), size * 0.7, 0, 0, FULL_CIRCLE);
        c.fill();
        c.restore();
      }
    }
    if (kind === 'marble') {
      c.strokeStyle = second;
      const near = (from: number, reach: number) => from + random() * reach * 2 - reach;
      for (let swirl = 0; swirl < 26; swirl++) {
        c.globalAlpha = 0.25 + random() * 0.5;
        c.lineWidth = 3 + random() * 20;
        const [x, y] = [near(0, radius), near(0, radius)];
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(near(x, 100), near(y, 100), near(x, 130), near(y, 130), near(x, 170), near(y, 170));
        c.stroke();
      }
      c.globalAlpha = 1;
    }
    const grooves = isLight(main) ? '#0000001c' : '#ffffff14';
    for (let groove = 84; groove < radius - 4; groove += 3.4) {
      c.strokeStyle = grooves;
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(0, 0, groove, 0, FULL_CIRCLE);
      c.stroke();
    }
    c.strokeStyle = isLight(main) ? '#00000040' : '#ffffff38';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(0, 0, radius - 2, 0, FULL_CIRCLE);
    c.stroke();
    c.restore();

    c.fillStyle = label.main;
    circle(c, 0, 0, 72);
    c.fillStyle = label.accent;
    c.fillRect(-46, -40, 92, 12);
    c.fillRect(-30, 26, 60, 8);
    circle(c, 0, 0, 20);
    c.globalCompositeOperation = 'destination-out';
    circle(c, 0, 0, 7);
  });
}

/** The light on a spinning record, which stays still while the record turns. */
export const paintShine = () =>
  paintOnce(VINYL_PIXELS, VINYL_PIXELS, (c) => {
    const light = c.createConicGradient(0, 210, 210);
    for (const [at, strength] of [[0, 0], [0.08, 0], [0.13, 0.3], [0.18, 0], [0.58, 0], [0.63, 0.3], [0.68, 0], [1, 0]]) {
      light.addColorStop(at, `rgba(255,255,255,${strength})`);
    }
    c.fillStyle = light;
    circle(c, 210, 210, 206);
  });

// ---- Drawn artwork

const DETAIL = 3;
/** Room around the artwork for parts that stick out, in shelf units. */
export const ORNAMENT_TOP = 14;
export const PLAYER_EDGE = 8;
let artwork: Promise<Map<string, Picture>> | undefined;

function fromSvg(svg: string, x: number, y: number, width: number, height: number): Promise<Picture> {
  return new Promise((resolve, reject) => {
    const [w, h] = [width * DETAIL, height * DETAIL];
    const image = new Image();
    image.onload = () => resolve(paintOnce(w, h, (c) => c.drawImage(image, 0, 0, w, h)));
    image.onerror = reject;
    const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${width} ${height}">`;
    image.src = `data:image/svg+xml,${encodeURIComponent(`${open}${svg}</svg>`)}`;
  });
}

/** Every decoration by name, and each player as `name/back` and `name/front`. Painted once per visit. */
export function loadArtwork(): Promise<Map<string, Picture>> {
  artwork ??= (async () => {
    const jobs: Array<[string, Promise<Picture>]> = [];
    for (const [name, [width, height, svg]] of Object.entries(ORNAMENTS)) {
      jobs.push([name, fromSvg(svg, 0, -ORNAMENT_TOP, width, height + ORNAMENT_TOP)]);
    }
    for (const [name, { width, height, back, front }] of Object.entries(PLAYER_ART)) {
      const paint = (svg: string) =>
        fromSvg(svg, -PLAYER_EDGE, -PLAYER_EDGE, width + PLAYER_EDGE * 2, height + PLAYER_EDGE * 2);
      jobs.push([`${name}/back`, paint(back)], [`${name}/front`, paint(front)]);
    }
    return new Map(await Promise.all(jobs.map(async ([name, picture]) => [name, await picture] as const)));
  })();
  return artwork;
}
