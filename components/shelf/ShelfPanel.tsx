import { Link } from '@tanstack/react-router';
import type { Album } from '../../lib/albums';
import { pressingDetails } from '../../lib/shelf/pressings';
import { Icons } from '../Icons';

const QUIET = 'btn btn-quiet px-4 max-md:flex-1';
const MAIN = 'btn btn-main px-4 max-md:flex-1';

interface ShelfPanelProps {
  album: Album;
  /** Its sleeve is open. */
  isOpen: boolean;
  onPlay: (album: Album) => void;
  onLookInside: (album: Album) => void;
  onCloseSleeve: () => void;
  onEdit: (album: Album) => void;
}

/** The record that's out of the shelf, and what you can do with it. What's playing is in the PlayingBar. */
export function ShelfPanel({ album, isOpen, onPlay, onLookInside, onCloseSleeve, onEdit }: ShelfPanelProps) {
  return (
    <div className="relative isolate flex flex-col gap-3 p-4 md:flex-row md:flex-wrap md:items-center">
      {/* The key plays it again for the next record. */}
      <span
        key={album.id}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-vinyl-accent/30 opacity-0 motion-safe:animate-panel-glow"
      />
      <div aria-live="polite" className="min-w-0 flex-1 md:basis-64">
        <p className="truncate text-xl font-bold leading-snug text-white">{album.title}</p>
        <p className="truncate text-sm text-gray-400">{[album.artist, pressingDetails(album.cover)].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="flex flex-wrap gap-2 md:flex-nowrap">
        {isOpen && (
          <button type="button" className={QUIET} onClick={() => onEdit(album)}>
            <Icons.Pencil /> Edit
          </button>
        )}
        <Link to="/albums/$albumId" params={{ albumId: album.id }} className={QUIET}>
          Album page
        </Link>
        {!isOpen && (
          <button type="button" className={QUIET} onClick={() => onLookInside(album)}>
            Look inside
          </button>
        )}
        <button type="button" className={MAIN} onClick={() => onPlay(album)}>
          <Icons.Turntable /> Put it on
        </button>
        {isOpen && (
          <button type="button" className={QUIET} onClick={onCloseSleeve}>
            Close the sleeve
          </button>
        )}
      </div>
    </div>
  );
}
