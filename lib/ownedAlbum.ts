import { SearchResultGroup, VinylRecord } from '../types';

type AlbumIdentity = Pick<SearchResultGroup, 'releaseGroupId' | 'artist' | 'title'>;

export function findOwnedAlbum(_collection: VinylRecord[], _album: AlbumIdentity): VinylRecord | undefined {
  return undefined;
}
