import { seededRandom } from './random';
import type { ShelfSettings } from './settings';

// The bookcase has its own units: a sleeve is 200 square.
export const SLEEVE = 200;
export const SPINE = 16;
export const BOARD = 24;
export const POST = 26;
/** The space between two boards. */
export const OPENING = 252;
export const ROW = OPENING + BOARD;
const PADDING = 14;
/** Between two bookcases standing side by side. */
const APART = 70;
/** How far the last three records before a gap lean, in degrees. */
const LEAN = [14, 8, 3.5];
/** Records' worth of space a small bookcase keeps free, so an open sleeve doesn't push any off the end. */
const FREE_ON_SMALL = 22;
/** The smallest bookcase, in records. It has to be wide enough for the player on top. */
const SMALLEST = { phone: 20, wide: 24 };
const GOLDEN_RATIO = 0.618034;

/** Somewhere a decoration can stand. */
export interface OrnamentSpot {
  key: string;
  at: number;
  /** The album just after it. */
  before: number;
  room: number;
}

export interface ShelfRow {
  /** Albums from `start` up to, but not including, `end`. */
  start: number;
  end: number;
  left: number;
  top: number;
  ornaments: OrnamentSpot[];
}

export interface SpineSpot {
  row: number;
  x: number;
  tilt: number;
}

export interface Bookcase {
  rows: ShelfRow[];
  spines: SpineSpot[];
  /** How wide the inside of a shelf is. */
  inner: number;
  /** The most shelves one bookcase has before another stands beside it. */
  tall: number;
  /** One bookcase with its posts, then all of them. */
  oneWidth: number;
  width: number;
  height: number;
}

type LayoutSettings = Pick<ShelfSettings, 'perShelf' | 'gaps' | 'gapSeed' | 'leaning'>;

/** Half as many on a phone, so a whole shelf fits across the screen. */
export const shelfCapacity = ({ perShelf }: Pick<ShelfSettings, 'perShelf'>, isPhone: boolean) =>
  isPhone ? Math.max(20, Math.round(perShelf / 2)) : perShelf;

/** Picks where each gap goes: well apart from the ones before it, and never the same as its neighbours. */
function gapPicker(places: number, edge: number, start: number) {
  const used = new Set<number>();
  // The fewest records either side of a gap is `edge`, unless it's at the end.
  const tidy = (at: number) => {
    const wrapped = at > places ? edge : at;
    return wrapped > places - edge ? places : wrapped;
  };
  let picked = 0;
  return () => {
    // Once every place has been used, start again, but keep clear of the last two.
    if (used.size >= places - 2 * edge + 2) {
      const recent = [...used].slice(-2);
      used.clear();
      recent.forEach((at) => used.add(at));
    }
    let at = tidy(edge + Math.floor(((start + picked++ * GOLDEN_RATIO) % 1) * (places - 2)));
    for (let tries = 0; used.has(at) && tries < places; tries++) at = tidy(at + 1);
    used.add(at);
    return at;
  };
}

export function buildBookcase(count: number, settings: LayoutSettings, isPhone: boolean): Bookcase {
  const fullSize = shelfCapacity(settings, isPhone);
  const gapSize = isPhone ? 11 : 13;
  // A few records would look lost in a full-size bookcase, so it starts small and grows in steps.
  const needed = count + (isPhone ? gapSize : FREE_ON_SMALL);
  const isSmall = count > 0 && needed < fullSize;
  const smallest = isPhone ? SMALLEST.phone : SMALLEST.wide;
  const capacity = isSmall ? Math.min(fullSize, Math.max(smallest, Math.ceil(needed / 5) * 5)) : fullSize;
  const inner = capacity * SPINE + PADDING * 2;
  const gapWidth = gapSize * SPINE;
  const random = seededRandom(settings.gapSeed * 977 + 13);
  const nextGap = gapPicker(capacity - gapSize, isPhone ? 2 : 3, random());

  const rows: ShelfRow[] = [];
  const spines: SpineSpot[] = [];
  let hadGap = true;
  do {
    const row = rows.length;
    const start = spines.length;
    // A shelf has one gap or none, and never two shelves in a row without. A few records stand together.
    const roll = random();
    const hasGap = !isSmall && (settings.gaps === 'all' || (settings.gaps === 'mix' && (!hadGap || roll < 0.55)));
    hadGap = hasGap;
    const holds = hasGap ? capacity - gapSize : capacity;
    const end = Math.min(start + holds, count);
    const gapAt = hasGap ? start + nextGap() : -1;

    const ornaments: OrnamentSpot[] = [];
    let x = PADDING;
    let runStart = start;
    for (let index = start; index < end; index++) {
      if (index === gapAt) {
        ornaments.push({ key: `${row}:gap`, at: x + 66 + (gapWidth - 66) / 2, before: index, room: gapWidth - 74 });
        x += gapWidth;
        runStart = index;
      }
      // Records only lean where there's room to.
      const runEnd = index < gapAt && gapAt < end ? gapAt : end;
      const hasRoom = runEnd < end || end < start + holds || gapAt === end;
      const tilt = settings.leaning && hasRoom && runEnd - runStart > 4 ? (LEAN[runEnd - index - 1] ?? 0) : 0;
      spines.push({ row, x: x + SLEEVE * Math.sin((tilt * Math.PI) / 180), tilt });
      x += SPINE;
    }

    // Whatever is left at the end gets decorations too.
    const free = x + 68;
    const room = inner - PADDING - free;
    if (room > 90) {
      const places = Math.max(1, Math.floor(room / 240));
      for (let place = 0; place < places; place++) {
        const isGap = gapAt === end;
        ornaments.push({
          key: isGap && places === 1 ? `${row}:gap` : `${row}:${place}`,
          at: free + (room * (place + 0.5)) / places,
          before: end,
          room: room / places - 12,
        });
      }
    }
    rows.push({ start, end, left: 0, top: 0, ornaments });
  } while (spines.length < count);

  // A full bookcase gets another beside it. They share a floor, so a part-filled one is shorter.
  const tall = isPhone ? Math.min(7, Math.max(4, Math.ceil(rows.length / 2))) : 4;
  const oneWidth = inner + POST * 2;
  const height = Math.min(rows.length, tall) * ROW + BOARD;
  rows.forEach((row, index) => {
    const bookcase = Math.floor(index / tall);
    const shelves = Math.min(tall, rows.length - bookcase * tall);
    row.left = bookcase * (oneWidth + APART);
    row.top = height - BOARD - shelves * ROW + (index % tall) * ROW;
  });
  const width = Math.ceil(rows.length / tall) * (oneWidth + APART) - APART;
  return { rows, spines, inner, tall, oneWidth, width, height };
}
