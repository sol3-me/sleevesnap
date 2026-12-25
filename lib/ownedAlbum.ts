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

/** Where an owned album's page is, as Album.id in lib/albums.ts. Undefined if it isn't owned. */
export function ownedAlbumId(collection: VinylRecord[], album: AlbumIdentity): string | undefined {
  const owned = findOwnedAlbum(collection, album);
  return owned?.releaseGroupId ?? owned?.id;
}
