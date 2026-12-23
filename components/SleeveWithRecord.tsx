import { AlbumCover } from './AlbumCover';

interface SleeveWithRecordProps {
  src?: string;
  /** Owned albums have their record peeking out. */
  isOwned: boolean;
}

/** A cover whose record slides out of the sleeve once you have it. */
export function SleeveWithRecord({ src, isOwned }: SleeveWithRecordProps) {
  return (
    <span className="relative block h-14 w-[4.5rem] shrink-0">
      <span
        aria-hidden="true"
        className={`absolute left-0 top-0.5 h-[3.25rem] w-[3.25rem] rounded-full border border-white/15 transition-all duration-500 ease-[cubic-bezier(0.3,1.5,0.5,1)] motion-reduce:transition-none ${
          isOwned ? 'translate-x-5 rotate-180' : 'translate-x-0.5 opacity-0'
        }`}
        style={{
          background:
            'radial-gradient(circle, #0b0b0d 0 6%, var(--color-vinyl-accent) 7% 32%, transparent 33%), repeating-radial-gradient(circle, #17171b 0 1px, #2e2e35 2px 3px)',
        }}
      />
      <AlbumCover src={src} className="relative h-14 w-14 bg-vinyl-700" />
    </span>
  );
}
