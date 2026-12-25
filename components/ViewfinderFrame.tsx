import type { Square } from '../lib/viewfinder';

const CORNERS = [
  'top-[-2px] left-[-2px] border-t-4 border-l-4 rounded-tl-2xl',
  'top-[-2px] right-[-2px] border-t-4 border-r-4 rounded-tr-2xl',
  'bottom-[-2px] left-[-2px] border-b-4 border-l-4 rounded-bl-2xl',
  'bottom-[-2px] right-[-2px] border-b-4 border-r-4 rounded-br-2xl',
];

interface ViewfinderFrameProps {
  square: Square;
  isCapturing: boolean;
  /** Turns the corners green, for a sleeve the user owns. */
  isOwned?: boolean;
  /** One short instruction above the frame. */
  hint?: string;
}

/** The square the user frames a sleeve in, with everything outside it dimmed. */
export function ViewfinderFrame({ square, isCapturing, isOwned = false, hint = 'Frame the sleeve in the square' }: ViewfinderFrameProps) {
  const position = {
    left: square.left,
    top: square.top,
    width: square.size,
    height: square.size,
    transform: isCapturing ? 'scale(0.92)' : 'scale(1)',
  };
  const border = isOwned ? 'border-green-400' : isCapturing ? 'border-vinyl-accent' : 'border-white/60';
  return (
    <>
      {/* Dim everything outside the square using a giant box-shadow "cutout". */}
      <div
        className="absolute rounded-2xl pointer-events-none transition-transform duration-200 ease-out"
        style={{ ...position, boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)' }}
      />
      {/* Frame border + corner brackets, like a scan/viewfinder reticle. */}
      <div
        className={`absolute rounded-2xl pointer-events-none border-2 transition-all duration-200 ease-out ${border}`}
        style={position}
      >
        {CORNERS.map((corner) => (
          <div key={corner} className={`absolute w-7 h-7 ${isOwned ? 'border-green-400' : 'border-vinyl-accent'} transition-colors ${corner}`} />
        ))}
      </div>
      <p role="status" className="absolute inset-x-0 text-center text-sm text-white/80" style={{ top: square.top - 36 }}>
        {hint}
      </p>
    </>
  );
}
