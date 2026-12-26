import type { SearchResultGroup, VinylRecord } from '../types';
import { isOwnPhoto } from './albums.js';
import { findOwnedAlbum } from './ownedAlbum.js';

export interface ArtistAlbumSection {
  heading: string;
  groups: SearchResultGroup[];
}

const STUDIO = 'Studio albums';
// The server sorts albums in this order too, so later pages never add to an earlier section.
const HEADINGS = [STUDIO, 'Soundtracks & other', 'Compilations', 'Live'] as const;

function headingFor({ secondaryTypes = [] }: SearchResultGroup): (typeof HEADINGS)[number] {
  const types = secondaryTypes.map((type) => type.trim().toLowerCase());
  if (types.length === 0) return STUDIO;
  if (types.includes('compilation')) return 'Compilations';
  return types.includes('live') ? 'Live' : 'Soundtracks & other';
}

export function sectionArtistAlbums(groups: SearchResultGroup[]): ArtistAlbumSection[] {
  return HEADINGS.map((heading) => ({ heading, groups: groups.filter((group) => headingFor(group) === heading) })).filter(
    (section) => section.groups.length > 0,
  );
}

export interface StudioProgress {
  owned: number;
  total: number;
}

/** Whether the last missing studio album was just added. Not when a page opens already complete. */
export function justFinishedStudioAlbums(before: StudioProgress | null, after: StudioProgress | null): boolean {
  if (!before || !after) return false;
  return before.owned < before.total && after.owned === after.total;
}

/** What to say above an album's editions, where a ticked album can otherwise look like it has nothing ticked. */
export function editionHint(isOwned: boolean, tickedEditions: number): string | null {
  if (!isOwned) return 'Ticking an edition adds the album too.';
  if (tickedEditions > 0) return null;
  return "You have this album. Any edition counts, so you don't need to pick one. If you know exactly which you own, tick it below.";
}

/** How many of the artist's studio albums are owned, or null until they have all loaded. */
export function studioProgress(
  groups: SearchResultGroup[],
  hasMore: boolean,
  collection: VinylRecord[],
): StudioProgress | null {
  const studio = groups.filter((group) => headingFor(group) === STUDIO);
  if (studio.length === 0 || (hasMore && studio.length === groups.length)) return null;
  return { owned: studio.filter((group) => findOwnedAlbum(collection, group)).length, total: studio.length };
}

/** Every record of this album in the collection. */
export function ownedRecords(collection: VinylRecord[], album: SearchResultGroup): VinylRecord[] {
  return collection.filter((record) => findOwnedAlbum([record], album));
}

/** Whether ticking the album again would bring back everything that unticking it removes. */
export function isJustTicked(records: VinylRecord[]): boolean {
  if (records.length !== 1) return false;
  const { musicBrainzId, notes, coverSource, coverUrl, thumbnailUrl } = records[0]!;
  const hasOwnPhoto = coverSource === 'user' || [coverUrl, thumbnailUrl].some((url) => url && isOwnPhoto(url));
  return !musicBrainzId && !notes && !hasOwnPhoto;
}

/** The collection once an album has been saved, given all of that album's records. */
export function withSavedAlbum(collection: VinylRecord[], saved: VinylRecord[]): VinylRecord[] {
  const albumIds = new Set(saved.map((record) => record.releaseGroupId));
  const recordIds = new Set(saved.map((record) => record.id));
  return [...saved, ...collection.filter((record) => !recordIds.has(record.id) && !albumIds.has(record.releaseGroupId))];
}

/** The studio albums still to get, besides one that was just added. */
export function otherStudioAlbums(groups: SearchResultGroup[], collection: VinylRecord[], addedAlbumId: string): SearchResultGroup[] {
  return groups.filter(
    (group) => headingFor(group) === STUDIO && group.releaseGroupId !== addedAlbumId && !findOwnedAlbum(collection, group),
  );
}
