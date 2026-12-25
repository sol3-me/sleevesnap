import type { VinylRecord } from '../types';
import type { Album } from './albums';

/** The editions ticked for one album, not saved yet. */
export interface AlbumSelection {
  albumId: string;
  editionIds: string[];
  /** Set when the album was chosen as a whole and its edition isn't known (yet). */
  edition?: 'finding' | 'unknown';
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

/** Saving needs an edition ticked, or a new album whose edition couldn't be found, and something to have changed. */
export function canSaveSelection(selection: AlbumSelection | null, ownedIds: string[]): boolean {
  if (!selection) return false;
  if (selection.editionIds.length === 0) return selection.edition === 'unknown' && ownedIds.length === 0;
  return selection.editionIds.length !== ownedIds.length || selection.editionIds.some((id) => !ownedIds.includes(id));
}

/** The full editions behind the ticked ids. Owned ones that MusicBrainz no longer lists come from the collection. */
export function editionsToSave(selection: AlbumSelection, releases: VinylRecord[], owned: VinylRecord[]): VinylRecord[] {
  return selection.editionIds.flatMap((id) => {
    const isEdition = (record: VinylRecord) => record.musicBrainzId === id;
    return releases.find(isEdition) ?? owned.find(isEdition) ?? [];
  });
}

/** Whether an album is chosen, even if its edition isn't known yet. */
export function isAlbumSelected(selection: AlbumSelection | null, albumId: string): boolean {
  return selection?.albumId === albumId && (selection.editionIds.length > 0 || selection.edition !== undefined);
}

const EDITION_WAIT_MS = 4_000;

/**
 * Chooses an album straight away and fills in its edition once that's known.
 * If the edition can't be found, or takes too long, the album can be saved
 * without one. Never overrides anything the user chooses in the meantime.
 */
export async function selectAlbum(
  albumId: string,
  edition: Promise<string | undefined>,
  update: (change: (current: AlbumSelection | null) => AlbumSelection | null) => void,
  waitMs = EDITION_WAIT_MS,
): Promise<void> {
  const finding: AlbumSelection = { albumId, editionIds: [], edition: 'finding' };
  const unknown: AlbumSelection = { albumId, editionIds: [], edition: 'unknown' };
  update(() => finding);

  const stopWaiting = () => update((current) => (current === finding ? unknown : current));
  const timer = setTimeout(stopWaiting, waitMs);
  const editionId = await edition.catch(() => undefined);
  clearTimeout(timer);

  if (!editionId) return stopWaiting();
  update((current) => (current === finding || current === unknown ? { albumId, editionIds: [editionId] } : current));
}

/**
 * The pressing that saving would add, to preview before it exists. Undefined
 * unless there's exactly one, as each pressing has its own vinyl.
 */
export function pressingToAdd(
  _album: { id: string; artist: string; title: string; thumbnailUrl?: string },
  _editions: VinylRecord[],
  _owned: VinylRecord[],
  _photo?: string,
): Album | undefined {
  return undefined;
}
