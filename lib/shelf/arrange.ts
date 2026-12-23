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
  place: number;
  isEmpty: boolean;
}

export function tabStops(_dividers: Map<number, string>, _count: number, _away: number): TabStop[] {
  return [];
}

export function shelfLabel(_dividers: Map<number, string>, _start: number, _end: number): string {
  return '-';
}
