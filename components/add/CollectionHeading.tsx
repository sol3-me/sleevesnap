import { useEffect, useRef, useState } from 'react';
import { Icons } from '../Icons';
import { AddSearch } from './AddSearch';

/**
 * The collection's title, with the ways to add beside it. The search opens in
 * the title's place, so it takes no room of its own. On wide screens an Add
 * button follows once this has scrolled away; phones have the camera button.
 */
export function CollectionHeading({ albumCount, onAdd }: { albumCount: number; onAdd: () => void }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isOutOfSight, setIsOutOfSight] = useState(false);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const observer = new IntersectionObserver((entries) => setIsOutOfSight(!entries.at(-1)?.isIntersecting));
    observer.observe(row);
    return () => observer.disconnect();
  }, []);

  const wasSearching = useRef(false);
  useEffect(() => {
    if (wasSearching.current && !isSearching) searchButtonRef.current?.focus({ preventScroll: true });
    wasSearching.current = isSearching;
  }, [isSearching]);

  return (
    <div ref={rowRef} className="flex min-h-12 items-center gap-2">
      {isSearching ? (
        <AddSearch onClose={() => setIsSearching(false)} />
      ) : (
        <>
          <div className="min-w-0 flex-1 md:flex md:items-baseline md:gap-3">
            <h2 className="text-2xl font-bold leading-tight tracking-tight text-white md:text-3xl">Collection</h2>
            <p className="text-xs font-medium text-gray-400 md:text-sm">
              {albumCount} {albumCount === 1 ? 'album' : 'albums'}
            </p>
          </div>
          <button
            ref={searchButtonRef}
            type="button"
            aria-label="Search for an album to add"
            title="Search for an album to add"
            onClick={() => setIsSearching(true)}
            className="btn-icon bg-white/5 text-white [&>svg]:h-5 [&>svg]:w-5"
          >
            <Icons.Search />
          </button>
          <button type="button" onClick={onAdd} className="btn btn-main max-md:hidden">
            <Icons.Plus /> Add records
          </button>
        </>
      )}
      {isOutOfSight && (
        <button
          type="button"
          onClick={onAdd}
          className="fixed bottom-8 right-8 z-30 inline-flex min-h-14 items-center gap-2 rounded-full bg-vinyl-accent px-6 font-bold text-vinyl-950 shadow-2xl transition-[background-color,opacity,translate] duration-200 hover:bg-vinyl-accent-soft max-md:hidden starting:translate-y-4 starting:opacity-0 motion-reduce:transition-none"
        >
          <Icons.Plus /> Add
        </button>
      )}
    </div>
  );
}
