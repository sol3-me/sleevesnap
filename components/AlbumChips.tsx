import { findOwnedAlbum } from '../lib/ownedAlbum';
import type { SearchResultGroup, VinylRecord } from '../types';
import { AlbumCover } from './AlbumCover';
import { AlbumTick } from './AlbumTick';

interface AlbumChipsProps {
  albums: SearchResultGroup[];
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
  /** Goes after the last album, in an `li`. */
  children?: any;
}

/** Albums to tick off, in one short row that slides sideways. Its box needs `px-3`. */
export function AlbumChips({ albums, collection, isSaving, onToggle, children }: AlbumChipsProps) {
  return (
    <ul className="no-scrollbar -mx-3 flex snap-x gap-2 overflow-x-auto px-3">
      {albums.map((group) => {
        const isOwned = findOwnedAlbum(collection, group) !== undefined;
        return (
          <li
            key={group.releaseGroupId}
            className="relative flex h-14 w-52 shrink-0 snap-start scroll-ml-3 items-center overflow-hidden rounded-xl bg-white/5"
          >
            <AlbumCover src={group.thumbnailUrl} className="h-14 w-14 rounded-none" />
            <span className="min-w-0 flex-1 pl-2.5">
              <span title={group.title} className="line-clamp-2 text-xs font-semibold leading-tight text-white">
                {group.title}
              </span>
              <span className="block text-[11px] text-gray-400">{group.firstReleaseDate?.slice(0, 4)}</span>
            </span>
            <AlbumTick
              title={group.title}
              isTicked={isSaving(group) ? !isOwned : isOwned}
              isSaving={isSaving(group)}
              onToggle={() => onToggle(group)}
            />
          </li>
        );
      })}
      {children}
    </ul>
  );
}
