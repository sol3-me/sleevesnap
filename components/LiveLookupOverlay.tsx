import type { Album } from '../lib/albums';
import type { LiveView } from '../lib/liveLookup';
import { FRAME_RATIO, type Square } from '../lib/viewfinder';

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
  onSearch: () => void;
}

const CARD = 'pointer-events-auto rounded-2xl p-3 text-sm shadow-lg';
const PILL = 'rounded-full bg-black/75 px-3 py-1 text-center text-xs text-white';

/** Drawn over the camera: an outline around the sleeve, and whether it's one the user owns. */
export function LiveLookupOverlay({ view, square, album, wasRejected, missing, onOpen, onReject, onSearch }: LiveLookupOverlayProps) {
  // Sleeves are looked for in the frame and the margin around it.
  const side = square.size / FRAME_RATIO;
  const margin = (side - square.size) / 2;
  const points = view.corners
    ?.map(({ x, y }) => `${Math.round(square.left - margin + x * side)},${Math.round(square.top - margin + y * side)}`)
    .join(' ');

  return (
    <div className="pointer-events-none absolute inset-0">
      {points && (
        <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
          <polygon
            points={points}
            strokeWidth={4}
            strokeLinejoin="round"
            className={album ? 'fill-green-400/15 stroke-green-400' : 'fill-transparent stroke-white/70'}
          />
        </svg>
      )}
      <div
        role="status"
        // A tap here isn't a tap on the camera, which would refocus it.
        onPointerDown={(event) => event.stopPropagation()}
        className="absolute inset-x-3 bottom-3 mx-auto flex max-w-md flex-col gap-2"
      >
        {album ? (
          <>
            <div className={`${CARD} flex items-center gap-3 bg-green-700 text-white`}>
              <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
                <span className="block font-bold">✓ You've got this</span>
                <span className="block truncate">{album.title}</span>
                <span className="block truncate text-green-100">{[album.artist, album.year].filter(Boolean).join(' · ')}</span>
              </button>
              <button type="button" onClick={onReject} className="min-h-11 shrink-0 rounded-full bg-black/25 px-4 font-semibold hover:bg-black/40">
                Not this one
              </button>
            </div>
            <p className={PILL}>Wrong album? Take a photo to search as normal</p>
          </>
        ) : wasRejected || view.isStranger ? (
          <div className={`${CARD} flex items-center gap-3 bg-black/75 text-white`}>
            <p className="flex-1">{wasRejected ? 'Take a photo to look it up.' : 'Not sure about this one. Take a photo to look it up.'}</p>
            <button type="button" onClick={onSearch} className="min-h-11 shrink-0 rounded-full bg-white/15 px-4 font-semibold hover:bg-white/25">
              Search by name
            </button>
          </div>
        ) : (
          <p className={`${CARD} bg-black/75 text-center text-white`}>
            Hold a sleeve in the square. If it's yours, it turns green. If not, take a photo to look it up.
          </p>
        )}
        {missing > 0 && !album && (
          <p className={PILL}>
            Still fetching the covers of {missing} {missing === 1 ? 'album' : 'albums'}
          </p>
        )}
      </div>
    </div>
  );
}
