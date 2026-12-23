import { arrangeAlbums, filedUnder, type Album } from '../albums';
import type { ShelfSettings } from './settings';

export interface ArrangedShelf {
  albums: Album[];
  /** The text on each divider, by the position of the album it stands in front of. */
  dividers: Map<number, string>;
}

const OTHER = '#';
// These don't come apart into a plain letter and an accent.
const PLAIN_LETTER: Record<string, string> = { Ø: 'O', Œ: 'O', Æ: 'A', Ł: 'L', Đ: 'D', Ð: 'D', Þ: 'T', ẞ: 'S' };

function letterFor({ artist }: Album): string {
  const first = filedUnder(artist).normalize('NFD').charAt(0).toUpperCase();
  const letter = PLAIN_LETTER[first] ?? first;
  return /^[A-Z]$/.test(letter) ? letter : OTHER;
}

const decadeFor = ({ year }: Album) => (year ? `${year.charAt(2)}0s` : '?');

/** Puts albums in shelf order. Without dividers, they stay in the order they were given. */
export function arrangeShelf(albums: Album[], by: Pick<ShelfSettings, 'dividers' | 'dividersBy'>): ArrangedShelf {
  if (!by.dividers) return { albums, dividers: new Map() };

  const isArtist = by.dividersBy === 'artist';
  const labelFor = isArtist ? letterFor : decadeFor;
  let ordered = arrangeAlbums(albums, 'none', isArtist ? 'artist' : 'year')[0]?.albums ?? [];
  if (isArtist) {
    // Grouping by letter first means a letter can never get two dividers.
    const rank = (album: Album) => letterFor(album).replace(OTHER, '~');
    ordered = [...ordered].sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0));
  }

  const dividers = new Map<number, string>();
  ordered.forEach((album, index) => {
    const isFirst = index === 0 || labelFor(ordered[index - 1]) !== labelFor(album);
    if (isFirst) dividers.set(index, labelFor(album));
  });
  return { albums: ordered, dividers };
}

export interface TabStop {
  text: string;
  /** Where its first record is among those on the shelf, leaving out the one on the player. */
  place: number;
  /** Its only record is on the player. */
  isEmpty: boolean;
}

/** Where each divider leads. `away` is the position of the record on the player, or -1. */
export function tabStops(dividers: Map<number, string>, count: number, away: number): TabStop[] {
  const starts = [...dividers];
  return starts.map(([start, text], index) => {
    const end = starts[index + 1]?.[0] ?? count;
    return { text, place: start - (away >= 0 && away < start ? 1 : 0), isEmpty: away === start && end - start === 1 };
  });
}

/** For example "J to U", for the albums from `start` up to, but not including, `end`. */
export function shelfLabel(dividers: Map<number, string>, start: number, end: number): string {
  const before = [...dividers].filter(([index]) => index < end);
  const first = before.filter(([index]) => index <= start).at(-1)?.[1] ?? '';
  const last = before.at(-1)?.[1] ?? '';
  return first === last ? first : `${first} to ${last}`;
}

type Dividers = Pick<ShelfSettings, 'dividers' | 'dividersBy'>;
export const groupingSettings = (_grouping: string) => ({ dividers: false }) as Dividers;
export const groupingOf = (_settings: Dividers): string => '';
