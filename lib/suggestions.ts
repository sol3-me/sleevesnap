import type { SearchResultGroup, SimilarArtistAlbums, VinylRecord } from '../types';
import { albumReleaseGroupId, type Album } from './albums.js';
import { findOwnedAlbum } from './ownedAlbum.js';

const MAX_SUGGESTIONS = 8;

/** A number that looks random but is always the same for the same text (FNV-1a). */
function scramble(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash;
}

/** Albums to base the day's suggestions on, each by a different artist. */
export function pickSeeds(albums: Album[], day: number, count: number): Album[] {
  const artists = new Set<string>();
  return albums
    .filter(albumReleaseGroupId)
    .map((album) => ({ album, order: scramble(`${day} ${album.id}`) }))
    .sort((a, b) => a.order - b.order)
    .flatMap(({ album }) => {
      const artist = album.artist.trim().toLowerCase();
      if (artists.has(artist)) return [];
      artists.add(artist);
      return [album];
    })
    .slice(0, count);
}

/** Each similar artist's best-known album that isn't owned, or already suggested elsewhere on the page. */
export function pickSuggestions(
  similar: SimilarArtistAlbums[],
  collection: VinylRecord[],
  shown: ReadonlySet<string> = new Set(),
): SearchResultGroup[] {
  return similar
    .flatMap(({ albums }) => albums.find((album) => !shown.has(album.releaseGroupId) && !findOwnedAlbum(collection, album)) ?? [])
    .slice(0, MAX_SUGGESTIONS);
}
