import { useEffect, useState } from 'react';

interface AlbumCoverProps {
  src?: string;
  /** Tried when `src` is missing or won't load. */
  fallbackSrc?: string;
  /** Use instead of `src` when there are more places to look, best first. */
  urls?: string[];
  alt?: string;
  className: string;
  /** Called when none of the artwork will load. */
  onMissing?: () => void;
}

/** A square cover that shows a placeholder when there's no artwork. */
export function AlbumCover({ src, fallbackSrc, urls = [], alt = '', className, onMissing }: AlbumCoverProps) {
  // Each address once: moving on to the same one again wouldn't load anything, so it would never fail.
  const candidates = Array.from(new Set([src, fallbackSrc, ...urls].filter((url): url is string => Boolean(url))));
  const candidatesKey = candidates.join(' ');
  const [failures, setFailures] = useState(0);
  useEffect(() => setFailures(0), [candidatesKey]);

  const active = candidates[failures];
  return active ? (
    <img
      src={active}
      alt={alt}
      loading="lazy"
      onError={() => {
        setFailures((count) => count + 1);
        if (failures + 1 >= candidates.length) onMissing?.();
      }}
      className={`shrink-0 rounded-lg object-cover ${className}`}
    />
  ) : (
    <span aria-hidden="true" className={`shrink-0 flex items-center justify-center rounded-lg bg-vinyl-700 text-gray-400 ${className}`}>
      ♪
    </span>
  );
}
