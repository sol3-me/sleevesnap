import { Link } from '@tanstack/react-router';
import type { Album } from '../../lib/albums';
import { pressingDetails } from '../../lib/shelf/pressings';
import { Icons } from '../Icons';
import { DroppingCover } from './DroppingCover';

const QUIET = 'btn btn-quiet px-4 max-md:flex-1';
const MAIN = 'btn btn-main px-4 max-md:flex-1';

interface ShelfPanelProps {
  album: Album;
  /** Its sleeve is open. */
  isOpen: boolean;
  /** Where a record's cover is in the window, if it's showing on the shelf. */
  coverOnShelf: (id: string) => DOMRect | undefined;
  /** Whether the slider is being held. */
  isSliderHeld: () => boolean;
  onPlay: (album: Album) => void;
  onLookInside: (album: Album) => void;
  onCloseSleeve: () => void;
  onEdit: (album: Album) => void;
}

/** The record that's out of the shelf, and what you can do with it. What's playing is in the PlayingBar. */
export function ShelfPanel({ album, isOpen, coverOnShelf, isSliderHeld, onPlay, onLookInside, onCloseSleeve, onEdit }: ShelfPanelProps) {
  return (
    <div className="flex flex-col gap-3 p-4 md:flex-row md:flex-wrap md:items-center">
      <div className="flex min-w-0 items-center gap-3 md:flex-1 md:basis-72">
        <DroppingCover key={album.id} album={album} coverOnShelf={coverOnShelf} isSliderHeld={isSliderHeld} />
        <div aria-live="polite" className="min-w-0 flex-1">
          <p className="truncate text-xl font-bold leading-snug text-white">{album.title}</p>
          <p className="truncate text-sm text-gray-400">{[album.artist, pressingDetails(album.cover)].filter(Boolean).join(' · ')}</p>
        </div>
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
