import { useEffect, useState } from 'react';

interface AlbumCoverProps {
  src?: string;
  /** Tried when `src` is missing or won't load. */
  fallbackSrc?: string;
  alt?: string;
  className: string;
}

/** A square cover that shows a placeholder when there's no artwork. */
export function AlbumCover({ src, fallbackSrc, alt = '', className }: AlbumCoverProps) {
  const candidates = [src, fallbackSrc].filter((url): url is string => Boolean(url));
  const [failures, setFailures] = useState(0);
  useEffect(() => setFailures(0), [src, fallbackSrc]);

  const active = candidates[failures];
  return active ? (
    <img
      src={active}
      alt={alt}
      loading="lazy"
      onError={() => setFailures((count) => count + 1)}
      className={`shrink-0 rounded-lg object-cover ${className}`}
    />
  ) : (
    <span aria-hidden="true" className={`shrink-0 flex items-center justify-center rounded-lg bg-vinyl-700 text-gray-400 ${className}`}>
      ♪
    </span>
  );
}
