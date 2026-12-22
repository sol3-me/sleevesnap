/** The editions ticked for one album, not saved yet. */
export interface AlbumSelection {
  albumId: string;
  editionIds: string[];
}

/** What's ticked for an album: the unsaved choice if it's about this album, otherwise what's owned. */
export function tickedEditions(_selection: AlbumSelection | null, _albumId: string, _ownedIds: string[]): string[] {
  return [];
}

/** Ticks or unticks an edition. Choosing from another album starts again from that album. */
export function toggleEdition(
  _selection: AlbumSelection | null,
  albumId: string,
  _ownedIds: string[],
  _editionId: string,
): AlbumSelection {
  return { albumId, editionIds: [] };
}

/** Saving needs at least one edition ticked, and something to have changed. */
export function canSaveSelection(_selection: AlbumSelection | null, _ownedIds: string[]): boolean {
  return false;
}
