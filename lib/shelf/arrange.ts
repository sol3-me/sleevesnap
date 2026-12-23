import { groupAlbums, type Album, type AlbumGrouping, type AlbumOrder } from '../albums';
import type { ShelfSettings } from './settings';

export interface ArrangedShelf {
  albums: Album[];
  /** The text on each divider, by the position of the album it stands in front of. */
  dividers: Map<number, string>;
}

type DividerSettings = Pick<ShelfSettings, 'dividers' | 'dividersBy'>;

/** The dividers and the covers' grouping are one choice. */
export const groupingOf = ({ dividers, dividersBy }: DividerSettings): AlbumGrouping => (dividers ? dividersBy : 'none');

/** What to change on the shelf for a grouping. Turning it off remembers what it was. */
export const groupingSettings = (grouping: AlbumGrouping): Partial<DividerSettings> =>
  grouping === 'none' ? { dividers: false } : { dividers: true, dividersBy: grouping };

/** Puts albums in shelf order. They must be sorted already: inside each divider, and without any, they stay in the order given. */
export function arrangeShelf(albums: Album[], settings: Partial<DividerSettings>, order: AlbumOrder): ArrangedShelf {
  const grouping = settings.dividers ? (settings.dividersBy ?? 'none') : 'none';
  const dividers = new Map<number, string>();
  const ordered: Album[] = [];
  for (const section of groupAlbums(albums, grouping, order)) {
    if (section.tab) dividers.set(ordered.length, section.tab);
    ordered.push(...section.albums);
  }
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
