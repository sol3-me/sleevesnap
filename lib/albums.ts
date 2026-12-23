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

export const ALBUM_SORTS = { added: 'Date added', title: 'Title', artist: 'Artist', year: 'Release year' } as const;
export const ALBUM_GROUPINGS = { none: 'No grouping', artist: 'Artist', year: 'Year', decade: 'Decade' } as const;
export type AlbumSort = keyof typeof ALBUM_SORTS;
export type AlbumGrouping = keyof typeof ALBUM_GROUPINGS;

export interface AlbumSection {
  heading: string;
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

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
/** Record shops file The Beatles under B. */
export const filedUnder = (name: string) => name.trim().replace(/^the\s+/i, '');
const byTitle = (a: Album, b: Album) => byText(filedUnder(a.title), filedUnder(b.title));
const byArtist = (a: Album, b: Album) => byText(filedUnder(a.artist), filedUnder(b.artist));
// Unknown years go last.
const byYear = (a: Album, b: Album) => byText(a.year ?? '9999', b.year ?? '9999');

const COMPARE: Record<AlbumSort, (a: Album, b: Album) => number> = {
  added: (a, b) => b.dateAdded - a.dateAdded,
  title: byTitle,
  artist: (a, b) => byArtist(a, b) || byYear(a, b) || byTitle(a, b),
  year: (a, b) => byYear(a, b) || byArtist(a, b) || byTitle(a, b),
};

const HEADING: Record<Exclude<AlbumGrouping, 'none'>, (album: Album) => string> = {
  artist: (album) => album.artist.trim(),
  year: (album) => album.year ?? 'Unknown year',
  decade: (album) => (album.year ? `${album.year.slice(0, 3)}0s` : 'Unknown year'),
};

export function arrangeAlbums(albums: Album[], grouping: AlbumGrouping, sort: AlbumSort): AlbumSection[] {
  const sorted = [...albums].sort(COMPARE[sort]);
  if (sorted.length === 0) return [];
  if (grouping === 'none') return [{ heading: '', albums: sorted }];

  const sections = new Map<string, AlbumSection>();
  for (const album of sorted) {
    const heading = HEADING[grouping](album);
    const section = sections.get(heading.toLowerCase());
    if (section) section.albums.push(album);
    else sections.set(heading.toLowerCase(), { heading, albums: [album] });
  }
  const compareSections = grouping === 'artist' ? byArtist : byYear;
  return Array.from(sections.values()).sort((a, b) => compareSections(a.albums[0], b.albums[0]));
}

/** Photos the user took are served by us; official artwork comes from the Cover Art Archive. */
export const isOwnPhoto = (url: string) => url.includes('/covers/');

/** Artwork to try for an album, best first. The user's photo only leads when they chose it. */
export function albumCoverUrls({ cover }: Album): string[] {
  const urls = [
    cover.coverUrl,
    cover.thumbnailUrl,
    cover.releaseGroupId && `https://coverartarchive.org/release-group/${cover.releaseGroupId}/front-500`,
    cover.musicBrainzId && `https://coverartarchive.org/release/${cover.musicBrainzId}/front-500`,
  ].filter((url): url is string => Boolean(url));
  if (cover.coverSource === 'user') return urls;
  return [...urls.filter((url) => !isOwnPhoto(url)), ...urls.filter(isOwnPhoto)];
}

/** For example "1997 · 12" Vinyl, CD · 2 editions". */
export function albumDetails({ year, records }: Album): string {
  const formats = Array.from(new Set(records.map((record) => record.format).filter(Boolean)));
  return [year, formats.join(', '), records.length > 1 && `${records.length} editions`].filter(Boolean).join(' · ');
}

export function ownedEditionIds(album: Album | undefined): string[] {
  return (album?.records ?? []).map((record) => record.musicBrainzId).filter((id): id is string => Boolean(id));
}

export const sortAlbums = (albums: Album[], _sort: AlbumSort): Album[] => albums;
