import { SearchResultGroup, VinylRecord } from '../types';

type AlbumIdentity = Pick<SearchResultGroup, 'releaseGroupId' | 'artist' | 'title'>;

const normalize = (value: string) => value.trim().toLowerCase();

/**
 * The collection record for an album, whichever edition it is. Records saved
 * before album ids were stored fall back to matching artist and title.
 */
export function findOwnedAlbum(collection: VinylRecord[], album: AlbumIdentity): VinylRecord | undefined {
  return collection.find((record) =>
    record.releaseGroupId
      ? record.releaseGroupId === album.releaseGroupId
      : normalize(record.artist) === normalize(album.artist) && normalize(record.title) === normalize(album.title),
  );
}
