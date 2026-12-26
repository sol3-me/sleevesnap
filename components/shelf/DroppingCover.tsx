import React, { useEffect, useRef, useState } from 'react';
import { albumCoverUrls, type Album } from '../../lib/albums';
import { placeFrom, whenStill } from '../../lib/shelf/coverDrop';
import { AlbumCover } from '../AlbumCover';

const DROP_MS = 480;

interface DroppingCoverProps {
  album: Album;
  /** Where its cover is in the window, if it's showing on the shelf. */
  coverOnShelf: (id: string) => DOMRect | undefined;
  /** Whether the slider is being held. The cover waits until it's let go. */
  isSliderHeld: () => boolean;
}

/**
 * An empty sleeve that the album's cover drops into from the shelf, which shows
 * that what's beside it is about that record. Give it a key, so that each
 * record starts with an empty sleeve.
 */
export const DroppingCover: React.FC<DroppingCoverProps> = ({ album, coverOnShelf, isSliderHeld }: DroppingCoverProps) => {
  const sleeveRef = useRef<HTMLSpanElement>(null);
  const coverRef = useRef<HTMLSpanElement>(null);
  const [hasDropped, setHasDropped] = useState(false);
  const latest = useRef({ coverOnShelf, isSliderHeld });
  latest.current = { coverOnShelf, isSliderHeld };

  useEffect(
    () =>
      whenStill(
        () => {
          const from = latest.current.coverOnShelf(album.id);
          return from && sleeveRef.current ? placeFrom(from, sleeveRef.current.getBoundingClientRect()) : undefined;
        },
        (place) => {
          setHasDropped(true);
          if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
          // With nowhere to drop from, it fades in.
          const start = place ? { transform: `translate(${place.x}px, ${place.y}px) scale(${place.scale})` } : { opacity: 0 };
          const end = place ? { transform: 'none' } : { opacity: 1 };
          coverRef.current?.animate([start, end], { duration: DROP_MS, easing: 'cubic-bezier(0.5, 0, 0.3, 1)' });
        },
        () => latest.current.isSliderHeld(),
      ),
    [],
  );

  return (
    <span ref={sleeveRef} className="relative h-14 w-14 shrink-0">
      <EmptySleeve />
      <span
        data-cover
        ref={coverRef}
        className={`pointer-events-none absolute inset-0 z-10 origin-top-left ${hasDropped ? '' : 'motion-safe:opacity-0'}`}
      >
        <AlbumCover urls={albumCoverUrls(album)} className="h-full w-full" />
      </span>
    </span>
  );
};

function EmptySleeve() {
  return (
    <svg data-empty-sleeve aria-hidden="true" viewBox="0 0 56 56" className="absolute inset-0 h-full w-full">
      <rect width="56" height="56" rx="8" className="fill-vinyl-600" />
      <circle cx="28" cy="28" r="18" className="fill-vinyl-900" />
      <circle cx="28" cy="28" r="12.5" fill="none" strokeWidth="1" className="stroke-white/25" />
      <circle cx="28" cy="28" r="6.5" className="fill-gray-300" />
      <circle cx="28" cy="28" r="1.5" className="fill-vinyl-900" />
    </svg>
  );
}
