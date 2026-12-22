import type { VinylRecord } from '../types';

/** The editions ticked for one album, not saved yet. */
export interface AlbumSelection {
  albumId: string;
  editionIds: string[];
}

/** What's ticked for an album: the unsaved choice if it's about this album, otherwise what's owned. */
export function tickedEditions(selection: AlbumSelection | null, albumId: string, ownedIds: string[]): string[] {
  return selection?.albumId === albumId ? selection.editionIds : ownedIds;
}

/** Ticks or unticks an edition. Choosing from another album starts again from that album. */
export function toggleEdition(
  selection: AlbumSelection | null,
  albumId: string,
  ownedIds: string[],
  editionId: string,
): AlbumSelection {
  const ticked = tickedEditions(selection, albumId, ownedIds);
  return {
    albumId,
    editionIds: ticked.includes(editionId) ? ticked.filter((id) => id !== editionId) : [...ticked, editionId],
  };
}

/** Saving needs at least one edition ticked, and something to have changed. */
export function canSaveSelection(selection: AlbumSelection | null, ownedIds: string[]): boolean {
  if (!selection || selection.editionIds.length === 0) return false;
  return selection.editionIds.length !== ownedIds.length || selection.editionIds.some((id) => !ownedIds.includes(id));
}

/** The full editions behind the ticked ids. Owned ones that MusicBrainz no longer lists come from the collection. */
export function editionsToSave(selection: AlbumSelection, releases: VinylRecord[], owned: VinylRecord[]): VinylRecord[] {
  return selection.editionIds.flatMap((id) => {
    const isEdition = (record: VinylRecord) => record.musicBrainzId === id;
    return releases.find(isEdition) ?? owned.find(isEdition) ?? [];
  });
}

export function isAlbumSelected(_selection: AlbumSelection | null, _albumId: string): boolean {
  return false;
}

export async function selectAlbum(
  _albumId: string,
  _edition: Promise<string | undefined>,
  _update: (change: (current: AlbumSelection | null) => AlbumSelection | null) => void,
  _waitMs?: number,
): Promise<void> {
  await _edition.catch(() => undefined);
}
