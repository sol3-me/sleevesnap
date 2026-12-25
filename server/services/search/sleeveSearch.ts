/** What a photo of a sleeve, or someone correcting it, says about an album. Any of it may be wrong. */
export interface SleeveDetails {
  title?: string;
  artist?: string;
  year?: string;
}

interface Album {
  title: string;
  artist: string;
  firstReleaseDate?: string;
}

const VARIOUS = new Set(['various', 'various artists', 'v a', 'va']);
const PLACEHOLDERS = new Set([...VARIOUS, 'soundtrack', 'original soundtrack', 'original motion picture soundtrack', 'unknown', 'unknown artist']);

/** Words too common to make two titles alike. */
const FILLER = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'not', 'of', 'on', 'or', 'the', 'to', 'with']);

const MIN_TITLE_LIKENESS = 0.5;
const MIN_ARTIST_LIKENESS = 0.6;
/** Below 1, so an exact title beats the artist's unrelated albums, and above a half, so half a title by the right artist beats a stranger's. */
const ARTIST_WEIGHT = 0.7;

/** Lower-case words, without accents or punctuation. */
function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/[\p{M}'’‘]/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** The words worth comparing, or all of them for a name like "The The". */
function keyWords(text: string): string[] {
  const all = [...new Set(words(text))];
  const key = all.filter((word) => !FILLER.has(word));
  return key.length > 0 ? key : all;
}

/** True for credits like "Various Artists" that don't name anyone. */
export function isPlaceholderArtist(artist: string): boolean {
  return PLACEHOLDERS.has(words(artist).join(' '));
}

export function isVariousArtists(artist: string): boolean {
  return VARIOUS.has(words(artist).join(' '));
}

/** How much two names have in common: 0 for no shared words, 1 for all of them. */
function likeness(a: string, b: string): number {
  const left = keyWords(a);
  const right = new Set(keyWords(b));
  if (left.length === 0 || right.size === 0) return 0;
  return (2 * left.filter((word) => right.has(word)).length) / (left.length + right.size);
}

/** How much of the wanted title's start the other shares, from 0 to 1. */
function sharedStart(wanted: string, other: string): number {
  const left = keyWords(wanted);
  const right = keyWords(other);
  const firstDifference = left.findIndex((word, i) => word !== right[i]);
  return left.length === 0 || firstDifference === -1 ? 1 : firstDifference / left.length;
}

/**
 * One query for anything that might be the album: any of the title's words, or
 * the same artist. It's deliberately broad, so pass the results to closestAlbums.
 */
export function buildLooseQuery({ title = '', artist = '' }: SleeveDetails): string {
  // Lower case matters: a capitalised OR or NOT in a title would be read as an instruction.
  const titleWords = keyWords(title);
  if (titleWords.length === 0) return '';
  const clauses = [
    `releasegroup:(${titleWords.join(' AND ')})`,
    `releasegroup:(${titleWords.join(' OR ')})`,
  ];
  const artistWords = words(artist);
  if (artistWords.length > 0 && !isPlaceholderArtist(artist)) clauses.push(`artist:"${artistWords.join(' ')}"`);
  return clauses.join(' OR ');
}

/** The albums enough like the sleeve to be worth showing, closest first. */
export function closestAlbums<T extends Album>({ title = '', artist = '', year = '' }: SleeveDetails, albums: T[]): T[] {
  const namedArtist = isPlaceholderArtist(artist) ? '' : artist;
  const isCompilation = isVariousArtists(artist);
  return albums
    .map((album) => {
      const byTitle = likeness(title, album.title);
      const byArtist = likeness(namedArtist, album.artist);
      const sameYear = Boolean(year) && album.firstReleaseDate?.startsWith(year.slice(0, 4));
      return {
        album,
        isSimilar: byTitle >= MIN_TITLE_LIKENESS || byArtist >= MIN_ARTIST_LIKENESS,
        // A compilation's credit can't make an album similar, but it does tell similar ones apart.
        // The title says more than the artist. Ties go to the title that starts the same way, then to the year.
        score: byTitle + ARTIST_WEIGHT * (isCompilation && isVariousArtists(album.artist) ? 1 : byArtist) + sharedStart(title, album.title) / 20 + (sameYear ? 0.001 : 0),
      };
    })
    .filter(({ isSimilar }) => isSimilar)
    .sort((a, b) => b.score - a.score)
    .map(({ album }) => album);
}

/**
 * Queries for finding an album by its cover, each going less by what the
 * sleeve seemed to say: anything like it, then whatever the title is, then
 * whoever the artist is.
 */
export function buildWiderQueries({ title = '', artist = '' }: SleeveDetails): string[] {
  const loose = buildLooseQuery({ title, artist });
  const artistWords = words(artist);
  if (artistWords.length === 0 || isPlaceholderArtist(artist)) return loose ? [loose] : [];
  // "Official" leaves out bootlegs, which can outnumber a popular artist's own albums.
  const byArtist = `artist:"${artistWords.join(' ')}" AND primarytype:album AND status:official`;
  return [loose, byArtist, buildLooseQuery({ title })].filter(Boolean);
}
