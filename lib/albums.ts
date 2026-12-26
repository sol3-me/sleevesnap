import type { VinylRecord } from '../types';

/** One album in the collection, whichever and however many editions of it are owned. */
export interface Album {
  /** The MusicBrainz release group, or the first record's id when it isn't linked to one. */
  id: string;
  title: string;
  artist: string;
  /** When the album first came out, not when this edition was pressed. */
  year?: string;
  dateAdded: number;
  /** The record whose artwork stands for the album. */
  cover: VinylRecord;
  records: VinylRecord[];
}

export const ALBUM_SORTS = { added: 'Added', title: 'Title', artist: 'Artist', year: 'Year' } as const;
export const ALBUM_GROUPINGS = { none: 'None', artist: 'Artist', decade: 'Decade' } as const;
export type AlbumSort = keyof typeof ALBUM_SORTS;
export type AlbumGrouping = keyof typeof ALBUM_GROUPINGS;

export type SortDirection = 'asc' | 'desc';

/** What the collection is sorted by, and which way. */
export interface AlbumOrder {
  sort: AlbumSort;
  direction: SortDirection;
}

/** The way round you'd expect each sort to start: newest additions first, and everything else from the beginning. */
export const NATURAL_DIRECTION: Record<AlbumSort, SortDirection> = { added: 'desc', title: 'asc', artist: 'asc', year: 'asc' };

export interface AlbumSection {
  heading: string;
  /** The heading, short enough for a shelf divider. */
  tab: string;
  albums: Album[];
}

const nameKey = ({ artist, title }: Pick<VinylRecord, 'artist' | 'title'>) =>
  `${artist.trim().toLowerCase()}\n${title.trim().toLowerCase()}`;

function toAlbum(id: string, records: VinylRecord[]): Album {
  const [first] = records;
  const years = records.map((record) => record.albumYear ?? record.year).filter((year): year is string => Boolean(year));
  return {
    id,
    title: records.find((record) => record.releaseGroupTitle)?.releaseGroupTitle ?? first.title,
    artist: first.artist,
    year: years.sort()[0],
    dateAdded: Math.min(...records.map((record) => record.dateAdded)),
    cover: records.find((record) => record.coverSource === 'user') ?? first,
    records,
  };
}

/** Records with no album id join the album with the same artist and title, as in findOwnedAlbum. */
export function toAlbums(records: VinylRecord[]): Album[] {
  const idByName = new Map<string, string>();
  for (const record of records) {
    if (record.releaseGroupId) idByName.set(nameKey(record), record.releaseGroupId);
  }

  const recordsById = new Map<string, VinylRecord[]>();
  for (const record of records) {
    const id = record.releaseGroupId ?? idByName.get(nameKey(record)) ?? record.id;
    if (!record.releaseGroupId) idByName.set(nameKey(record), id);
    const existing = recordsById.get(id);
    if (existing) existing.push(record);
    else recordsById.set(id, [record]);
  }
  return Array.from(recordsById, ([id, owned]) => toAlbum(id, owned));
}

export function findAlbum(albums: Album[], id: string): Album | undefined {
  return albums.find((album) => album.id === id || album.records.some((record) => record.id === id));
}

type Compare = (a: Album, b: Album) => number;

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
/** Record shops file The Beatles under B. */
export const filedUnder = (name: string) => name.trim().replace(/^the\s+/i, '');
const byTitle: Compare = (a, b) => byText(filedUnder(a.title), filedUnder(b.title));
const byArtist: Compare = (a, b) => byText(filedUnder(a.artist), filedUnder(b.artist));
const byYear: Compare = (a, b) => byText(a.year ?? '', b.year ?? '');
const unknownYearsLast: Compare = (a, b) => Number(!a.year) - Number(!b.year);

// What each sort goes by, then what settles a tie. Turning a sort around leaves ties alone,
// so artists run from Z to A with each one's albums still in release order.
const COMPARE: Record<AlbumSort, [Compare, ...Compare[]]> = {
  added: [(a, b) => a.dateAdded - b.dateAdded],
  title: [byTitle],
  artist: [byArtist, unknownYearsLast, byYear, byTitle],
  year: [byYear, byArtist, byTitle],
};

export function sortAlbums(albums: Album[], { sort, direction }: AlbumOrder): Album[] {
  const [main, ...ties] = COMPARE[sort];
  const steps: Compare[] = [direction === 'asc' ? main : (a, b) => main(b, a), ...ties];
  if (sort === 'year') steps.unshift(unknownYearsLast);
  return [...albums].sort((a, b) => {
    for (const step of steps) {
      const result = step(a, b);
      if (result !== 0) return result;
    }
    return 0;
  });
}

const OTHER = '#';
// These don't come apart into a plain letter and an accent.
const PLAIN_LETTER: Record<string, string> = { Ø: 'O', Œ: 'O', Æ: 'A', Ł: 'L', Đ: 'D', Ð: 'D', Þ: 'T', ẞ: 'S' };

function letterFor({ artist }: Album): string {
  const first = filedUnder(artist).normalize('NFD').charAt(0).toUpperCase();
  const letter = PLAIN_LETTER[first] ?? first;
  return /^[A-Z]$/.test(letter) ? letter : OTHER;
}

/** Files albums by artist or decade, both on the shelf and in the covers below it. Inside a group they keep the order given. */
export function groupAlbums(albums: Album[], grouping: AlbumGrouping, { sort, direction }: AlbumOrder): AlbumSection[] {
  if (albums.length === 0) return [];
  if (grouping === 'none') return [{ heading: '', tab: '', albums }];

  const isArtist = grouping === 'artist';
  const sections = new Map<string, AlbumSection>();
  for (const album of albums) {
    const key = isArtist ? letterFor(album) : (album.year?.slice(0, 3) ?? '');
    const section = sections.get(key);
    if (section) section.albums.push(album);
    else if (isArtist) sections.set(key, { heading: key, tab: key, albums: [album] });
    else sections.set(key, { heading: key ? `${key}0s` : 'Unknown year', tab: key ? `${key.slice(2)}0s` : '?', albums: [album] });
  }
  // The groups only turn around when they're what is being sorted: Z to A, or newest decade first.
  const turn = direction === 'desc' && sort === (isArtist ? 'artist' : 'year') ? -1 : 1;
  // Unknown years, and artists that don't start with a letter, always go last.
  const isLast = (key: string) => key === '' || key === OTHER;
  return [...sections]
    .sort(([a], [b]) => Number(isLast(a)) - Number(isLast(b)) || (a < b ? -turn : turn))
    .map(([, section]) => section);
}

export const arrangeAlbums = (albums: Album[], grouping: AlbumGrouping, order: AlbumOrder): AlbumSection[] =>
  groupAlbums(sortAlbums(albums, order), grouping, order);

/** Photos the user took are served by us; official artwork comes from the Cover Art Archive. */
export const isOwnPhoto = (url: string) => url.includes('/covers/');

/** Artwork to try for an album, best first. The user's photo only leads when they chose it. */
export function albumCoverUrls({ cover }: Pick<Album, 'cover'>): string[] {
  const urls = [
    cover.coverUrl,
    cover.thumbnailUrl,
    cover.releaseGroupId && `https://coverartarchive.org/release-group/${cover.releaseGroupId}/front-500`,
    cover.musicBrainzId && `https://coverartarchive.org/release/${cover.musicBrainzId}/front-500`,
  ].filter((url): url is string => Boolean(url));
  if (cover.coverSource === 'user') return urls;
  return [...urls.filter((url) => !isOwnPhoto(url)), ...urls.filter(isOwnPhoto)];
}

/** Null for an album that hasn't been matched to one on MusicBrainz. */
export const albumReleaseGroupId = ({ records }: Album): string | null =>
  records.find((record) => record.releaseGroupId)?.releaseGroupId ?? null;

/** For example "1997 · 12" Vinyl, CD · 2 editions". */
export function albumDetails(album: Album): string {
  const { year, records } = album;
  const formats = Array.from(new Set(records.map((record) => record.format).filter(Boolean)));
  return [year, formats.join(', '), records.length > 1 && `${records.length} editions`, !albumReleaseGroupId(album) && 'Not matched yet']
    .filter(Boolean)
    .join(' · ');
}

export function ownedEditionIds(album: Album | undefined): string[] {
  return (album?.records ?? []).map((record) => record.musicBrainzId).filter((id): id is string => Boolean(id));
}
