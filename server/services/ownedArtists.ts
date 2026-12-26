import type { ReleaseGroupListItem } from './search/musicbrainzCatalogGateway.js';

export interface OwnedArtist {
  id: string;
  name: string;
  ownedIds: string[];
  studioAlbums: ReleaseGroupListItem[];
}

interface OwnedArtistFillerDeps {
  /** Who each album is by. Albums that are gone are left out. */
  findArtists: (albumIds: string[]) => Promise<Map<string, { id: string; name: string }>>;
  fetchStudioAlbums: (artistId: string) => Promise<ReleaseGroupListItem[]>;
  pauseMs?: number;
  now?: () => number;
}

export function readOwnedArtists(_userId: string): { artists: OwnedArtist[]; waiting: number } {
  return { artists: [], waiting: 0 };
}

export function createOwnedArtistFiller(_deps: OwnedArtistFillerDeps) {
  return { kick: () => {}, drain: async () => {} };
}
