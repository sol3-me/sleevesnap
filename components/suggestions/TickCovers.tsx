import { findOwnedAlbum } from '../../lib/ownedAlbum';
import type { SearchResultGroup, VinylRecord } from '../../types';
import { AlbumCover } from '../AlbumCover';
import { AlbumTick } from '../AlbumTick';

export interface TickCoversProps {
  albums: SearchResultGroup[];
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
}

// The page's own padding, so that covers slide right to the edge of the screen.
const ROW = 'no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 md:-mx-8 md:px-8';
const COVER = 'panel w-28 shrink-0 overflow-hidden md:w-36';

/** Covers of albums by different artists to tick off, in one row that slides sideways. */
export function TickCovers({ albums, collection, isSaving, onToggle }: TickCoversProps) {
  return (
    <ul className={ROW}>
      {albums.map((group) => {
        const isOwned = findOwnedAlbum(collection, group) !== undefined;
        return (
          <li key={group.releaseGroupId} className={COVER}>
            <div className="relative">
              <AlbumCover src={group.thumbnailUrl} className="aspect-square w-full rounded-none" />
              <span className="absolute -bottom-0.5 -right-0.5 before:absolute before:inset-2 before:rounded-full before:bg-vinyl-950/85 [&>button]:relative">
                <AlbumTick
                  title={group.title}
                  isTicked={isSaving(group) ? !isOwned : isOwned}
                  isSaving={isSaving(group)}
                  onToggle={() => onToggle(group)}
                />
              </span>
            </div>
            <div className="p-2.5">
              <p title={group.title} className="truncate text-sm font-semibold text-white">
                {group.title}
              </p>
              <p title={group.artist} className={`mt-0.5 truncate text-xs ${isOwned ? 'text-green-400' : 'text-gray-400'}`}>
                {isOwned ? 'Added' : group.artist}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Takes up as much room as the covers will. */
export function LoadingCovers() {
  return (
    <div role="status" aria-label="Looking for similar albums" className={`${ROW} animate-pulse`}>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className={COVER}>
          <div className="aspect-square w-full bg-white/5" />
          <div className="h-[3.625rem]" />
        </div>
      ))}
    </div>
  );
}
