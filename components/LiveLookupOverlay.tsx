import type { Album } from '../lib/albums';
import type { LiveView } from '../lib/liveLookup';
import { FRAME_RATIO, type Square } from '../lib/viewfinder';
import { Icons } from './Icons';
import { ViewfinderFrame } from './ViewfinderFrame';

export interface LiveLookupOverlayProps {
  view: LiveView;
  /** The viewfinder frame on screen. */
  square: Square;
  /** The owned album in view, if one was recognised. */
  album?: Album;
  /** True once the user has said an album was wrong. */
  wasRejected: boolean;
  /** How many albums can't be recognised yet, because their cover is still being fetched. */
  missing: number;
  onOpen: () => void;
  onReject: () => void;
  onNewCover: () => void;
}

/** Drawn over the camera: the frame, an outline around the sleeve, and whether it's one the user owns. */
export function LiveLookupOverlay({ view, square, album, wasRejected, missing, onOpen, onReject, onNewCover }: LiveLookupOverlayProps) {
  // Sleeves are looked for in the frame and the margin around it.
  const side = square.size / FRAME_RATIO;
  const margin = (side - square.size) / 2;
  const points = view.corners
    ?.map(({ x, y }) => `${Math.round(square.left - margin + x * side)},${Math.round(square.top - margin + y * side)}`)
    .join(' ');

  const instruction = () => {
    if (album) return '';
    if (wasRejected) return 'Snap to look it up.';
    if (view.isStranger) return 'Not recognised. Snap to look it up.';
    return "Line up a sleeve. Green means it's yours.";
  };

  return (
    <div className="pointer-events-none absolute inset-0">
      <ViewfinderFrame square={square} isCapturing={false} isOwned={Boolean(album)} hint={instruction()} />
      {points && (
        <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
          <polygon
            points={points}
            strokeWidth={2}
            strokeLinejoin="round"
            className={`fill-transparent ${album ? 'stroke-green-400' : 'stroke-white/70'}`}
          />
        </svg>
      )}
      <div role="status" className="absolute inset-x-4 bottom-4 mx-auto max-w-sm">
        {album ? (
          <div
            // A tap here isn't a tap on the camera, which would refocus it.
            onPointerDown={(event) => event.stopPropagation()}
            className="pointer-events-auto rounded-2xl bg-vinyl-900/95 p-3 text-white"
          >
            <button type="button" onClick={onOpen} className="flex w-full items-center gap-2 px-1 text-left">
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-green-400">✓ You've got this</span>
                <span className="block truncate text-sm">
                  {album.title} · {album.artist}
                </span>
              </span>
              <Icons.ChevronRight />
            </button>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={onNewCover} className="btn-small btn-quiet">
                New cover photo
              </button>
              <button type="button" onClick={onReject} className="btn-small btn-quiet">
                Not this
              </button>
            </div>
          </div>
        ) : missing > 0 ? (
          <p className="text-center text-xs text-white/70">
            Getting {missing} {missing === 1 ? 'cover' : 'covers'} ready
          </p>
        ) : null}
      </div>
    </div>
  );
}
