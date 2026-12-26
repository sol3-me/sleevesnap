import type { SearchResultGroup } from '../../types';
import { AlbumCover } from '../AlbumCover';
import { Sheet } from '../Sheet';

/** Checks before adding an album, as a cover in a grid is easy to tap by mistake. */
export function AskToAdd({ group, onAdd, onClose }: { group: SearchResultGroup; onAdd: () => void; onClose: () => void }) {
  return (
    <Sheet title="Add this to your collection?" onClose={onClose}>
      <div className="flex items-center gap-4 px-3 py-2">
        <AlbumCover src={group.thumbnailUrl} className="h-24 w-24" />
        <div className="min-w-0">
          <p className="line-clamp-3 text-lg font-semibold leading-tight text-white">{group.title}</p>
          <p className="mt-1 text-sm text-gray-400">{[group.artist, group.firstReleaseDate?.slice(0, 4)].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 px-1 pb-1">
        <button type="button" onClick={onClose} className="btn btn-quiet">
          Cancel
        </button>
        <button type="button" onClick={onAdd} className="btn btn-main">
          Add it
        </button>
      </div>
    </Sheet>
  );
}
