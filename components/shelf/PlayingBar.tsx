import { Link } from '@tanstack/react-router';
import { useRef } from 'react';
import { albumCoverUrls, type Album } from '../../lib/albums';
import { pressingDetails } from '../../lib/shelf/pressings';
import { AlbumCover } from '../AlbumCover';
import { Icons } from '../Icons';

// Always the same height, so the shelf below doesn't move when a record goes on or off.
const BAR = 'flex h-20 items-center gap-2 border-b border-white/5 px-4';
const BUTTON = 'btn btn-quiet px-4';
const ROW =
  'flex min-h-13 w-full items-center gap-4 rounded-xl px-3 text-left text-base font-medium text-white active:bg-white/10 [&>svg]:h-5 [&>svg]:w-5';

interface PlayingBarProps {
  playing?: Album;
  /** Its sleeve is open. */
  isOpen: boolean;
  onBrowse: () => void;
  onPutBack: () => void;
  /** Opens its sleeve, or closes it. */
  onSleeve: (album: Album) => void;
  onEdit: (album: Album) => void;
}

/** What's on the player, above the shelf. */
export function PlayingBar({ playing, isOpen, onBrowse, onPutBack, onSleeve, onEdit }: PlayingBarProps) {
  if (!playing) {
    return (
      <div className={BAR}>
        <span aria-hidden="true" className="mr-1 flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-vinyl-700 text-gray-400">
          <Icons.Turntable />
        </span>
        <p aria-live="polite" className="min-w-0 flex-1 truncate text-lg font-bold text-white">
          Nothing playing
        </p>
        <button type="button" aria-label="Choose a record" className="btn btn-main gap-1 px-4" onClick={onBrowse}>
          Choose <span className="max-md:hidden">a record</span>
        </button>
      </div>
    );
  }

  const sleeveLabel = isOpen ? 'Close the sleeve' : 'Look inside';
  return (
    <div className={BAR}>
      <button
        type="button"
        title={sleeveLabel}
        onClick={() => onSleeve(playing)}
        className="-ml-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left hover:bg-white/5"
      >
        <AlbumCover urls={albumCoverUrls(playing)} className="h-14 w-14" />
        <span aria-live="polite" className="min-w-0 flex-1 leading-tight">
          <span className="block text-xs font-bold text-vinyl-accent">Now playing</span>
          <span className="block truncate text-lg font-bold text-white">{playing.title}</span>
          <span className="block truncate text-sm text-gray-400">
            {[playing.artist, pressingDetails(playing.cover)].filter(Boolean).join(' · ')}
          </span>
        </span>
      </button>
      <div className="hidden shrink-0 gap-2 md:flex">
        {/* Narrower screens only have room for three. The cover does this too. */}
        <button type="button" className={`${BUTTON} max-lg:hidden`} onClick={() => onSleeve(playing)}>
          {sleeveLabel}
        </button>
        <Link to="/albums/$albumId" params={{ albumId: playing.id }} className={BUTTON}>
          Album page
        </Link>
        <button type="button" className={BUTTON} onClick={() => onEdit(playing)}>
          <Icons.Pencil /> Edit
        </button>
        <button type="button" className={BUTTON} onClick={onPutBack}>
          <Icons.PutBack /> Put it back
        </button>
      </div>
      <PhoneMenu playing={playing} sleeveLabel={sleeveLabel} onPutBack={onPutBack} onSleeve={onSleeve} onEdit={onEdit} />
    </div>
  );
}

interface PhoneMenuProps extends Pick<PlayingBarProps, 'onPutBack' | 'onSleeve' | 'onEdit'> {
  playing: Album;
  sleeveLabel: string;
}

/** The same buttons on a phone, where they don't fit beside the title. */
function PhoneMenu({ playing, sleeveLabel, onPutBack, onSleeve, onEdit }: PhoneMenuProps) {
  const sheetRef = useRef<HTMLDialogElement>(null);
  const close = () => sheetRef.current?.close();
  const closeAnd = (act: () => void) => () => {
    close();
    act();
  };
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="More for what's playing"
        className={`${BUTTON} md:hidden`}
        onClick={() => sheetRef.current?.showModal()}
      >
        More
      </button>
      <dialog
        ref={sheetRef}
        aria-label={playing.title}
        className="mx-auto mb-0 mt-auto w-full max-w-md rounded-t-3xl border border-b-0 border-white/10 bg-vinyl-800 text-white backdrop:bg-black/30"
        // The padding is on the inside, so only a tap outside lands on the dialog itself.
        onClick={(event: { target: EventTarget; currentTarget: EventTarget }) => event.target === event.currentTarget && close()}
      >
        <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mb-1 flex items-center justify-between gap-3 pl-3">
            <h3 className="min-w-0 truncate text-lg font-semibold">{playing.title}</h3>
            <button type="button" className="btn-small btn-quiet" onClick={close}>
              Done
            </button>
          </div>
          <button type="button" className={ROW} onClick={closeAnd(() => onSleeve(playing))}>
            <Icons.Disc /> {sleeveLabel}
          </button>
          <Link to="/albums/$albumId" params={{ albumId: playing.id }} className={ROW}>
            <Icons.Shelf /> Album page
          </Link>
          <button type="button" className={ROW} onClick={closeAnd(() => onEdit(playing))}>
            <Icons.Pencil /> Edit
          </button>
          <button type="button" className={ROW} onClick={closeAnd(onPutBack)}>
            <Icons.PutBack /> Put it back
          </button>
        </div>
      </dialog>
    </>
  );
}
