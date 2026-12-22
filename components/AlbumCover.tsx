import { useEffect, useState } from 'react';

/** A square cover that shows a placeholder when there's no artwork. */
export function AlbumCover({ src, alt = '', className }: { src?: string; alt?: string; className: string }) {
  const [hasFailed, setHasFailed] = useState(false);
  useEffect(() => setHasFailed(false), [src]);

  return src && !hasFailed ? (
    <img src={src} alt={alt} loading="lazy" onError={() => setHasFailed(true)} className={`shrink-0 rounded-lg object-cover ${className}`} />
  ) : (
    <span aria-hidden="true" className={`shrink-0 flex items-center justify-center rounded-lg bg-vinyl-700 text-gray-400 ${className}`}>
      ♪
    </span>
  );
}
