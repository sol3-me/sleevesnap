import type { ReleaseGroupListItem } from './search/musicbrainzCatalogGateway.js';
import type { Artist, FindSimilarArtists } from './similarArtists.js';

export interface SimilarArtistAlbums extends Artist {
  albums: ReleaseGroupListItem[];
}

interface SimilarAlbumsDeps {
  findArtist: (albumId: string) => Promise<Artist | null>;
  similarTo: FindSimilarArtists;
  /** A few of each artist's best-known albums, best first. */
  fetchBestAlbums: (artistIds: string[]) => Promise<Map<string, ReleaseGroupListItem[]>>;
  now?: () => number;
}

export function createSimilarAlbums(_deps: SimilarAlbumsDeps): (albumId: string) => Promise<SimilarArtistAlbums[]> {
  return async () => [];
}
