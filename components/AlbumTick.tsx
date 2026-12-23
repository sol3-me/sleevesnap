import { useState } from 'react';

interface AlbumTickProps {
  title: string;
  isTicked: boolean;
  isSaving: boolean;
  onToggle: () => void;
}

const SPARKS = Array.from({ length: 8 }, (_, i) => i * 45);

/** One tap to say you have an album. Its row must be `relative`, for the flash across it. */
export function AlbumTick({ title, isTicked, isSaving, onToggle }: AlbumTickProps) {
  // Only a tap celebrates. Albums already ticked when the page opens stay calm.
  const [wasTapped, setWasTapped] = useState(false);
  const isCelebrating = wasTapped && isTicked;

  const toggle = () => {
    setWasTapped(!isTicked);
    if (!isTicked) navigator.vibrate?.(15);
    onToggle();
  };

  return (
    <>
      {isCelebrating && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-green-400/20 opacity-0 motion-safe:animate-tick-flash" />
      )}
      <button
        type="button"
        role="checkbox"
        aria-checked={isTicked}
        aria-label={`I have ${title}`}
        disabled={isSaving}
        onClick={toggle}
        className="group flex h-14 w-14 shrink-0 items-center justify-center"
      >
        <span
          className={`relative flex h-9 w-9 items-center justify-center rounded-full border-2 transition-colors group-active:scale-90 ${
            isTicked
              ? 'border-green-400 bg-green-500 text-vinyl-950 shadow-[0_0_14px_rgb(34_197_94/45%)]'
              : 'border-gray-500 text-gray-600 group-hover:border-green-400 group-hover:text-green-400'
          } ${isCelebrating ? 'motion-safe:animate-tick-pop' : ''}`}
        >
          {isCelebrating && (
            <span aria-hidden="true" className="absolute inset-0 hidden motion-safe:block">
              <span className="absolute inset-0 animate-tick-ring rounded-full border-2 border-green-400 opacity-0" />
              {SPARKS.map((degrees, i) => (
                <span key={degrees} className="absolute inset-0 flex items-center justify-center" style={{ rotate: `${degrees}deg` }}>
                  <span className={`h-1.5 w-1.5 animate-tick-spark rounded-full opacity-0 ${i % 2 ? 'bg-vinyl-accent' : 'bg-green-300'}`} />
                </span>
              ))}
            </span>
          )}
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
            <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} strokeDasharray={1} className={isCelebrating ? 'motion-safe:animate-tick-draw' : ''} />
          </svg>
        </span>
      </button>
    </>
  );
}
