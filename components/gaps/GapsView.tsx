import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAlbumTicks } from '../../hooks/useAlbumTicks';
import { useOwnedArtists } from '../../hooks/useOwnedArtists';
import { findAlbum, type Album } from '../../lib/albums';
import type { CardDensity } from '../../lib/collectionGrid';
import { addGapsRows, type GapsRow } from '../../lib/gaps';
import { findOwnedAlbum } from '../../lib/ownedAlbum';
import type { SearchResultGroup, VinylRecord } from '../../types';
import { Icons } from '../Icons';
import { ArtistGaps } from './ArtistGaps';
import { AskToAdd } from './AskToAdd';

interface GapsViewProps {
  collection: VinylRecord[];
  albums: Album[];
  drawCard: (album: Album) => any;
  density: CardDensity;
  gridClassName: string;
  gridTemplateColumns: string;
  onHide: () => void;
}

/** Each artist's studio albums, with the ones that aren't in the collection faded. */
export function GapsView({ collection, albums, drawCard, density, gridClassName, gridTemplateColumns, onHide }: GapsViewProps) {
  const { data, isError } = useOwnedArtists();
  const { toggle, isSaving } = useAlbumTicks();
  const [rows, setRows] = useState<GapsRow[]>(() => addGapsRows([], data?.artists ?? [], albums, collection));
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [asking, setAsking] = useState<SearchResultGroup | null>(null);
  const [perRow, setPerRow] = useState(3);
  const rootRef = useRef<HTMLDivElement>(null);

  // Only when artists arrive. The rows keep the collection as it was then.
  useEffect(() => {
    if (data) setRows((current) => addGapsRows(current, data.artists, albums, collection));
  }, [data]);

  const hasRows = rows.length > 0;
  useLayoutEffect(() => {
    const root = rootRef.current;
    const grid = root?.querySelector('[data-gaps-grid]');
    if (!root || !grid) return;
    const measure = () => setPerRow(getComputedStyle(grid).gridTemplateColumns.split(' ').length);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [hasRows, gridTemplateColumns]);

  const drawOwned = (albumId: string) => {
    const album = findAlbum(albums, albumId);
    return album ? drawCard(album) : null;
  };

  const waiting = data?.waiting ?? 0;
  const status = isError && !hasRows
    ? "Couldn't load your gaps. Please try again in a moment."
    : !data || waiting > 0
      ? hasRows
        ? 'Looking up more of your artists. They appear here as they come in.'
        : 'Looking up your artists. The first time can take a few minutes.'
      : hasRows
        ? null
        : 'No gaps to show. None of your albums has an artist we could look up.';

  return (
    <div ref={rootRef}>
      {rows.map((row) => (
        <ArtistGaps
          key={row.id}
          row={row}
          drawOwned={drawOwned}
          isOwned={(group) => findOwnedAlbum(collection, group) !== undefined}
          isSaving={isSaving}
          density={density}
          perRow={perRow}
          isOpen={openIds.includes(row.id)}
          onOpen={() => setOpenIds([...openIds, row.id])}
          onAsk={setAsking}
          gridClassName={gridClassName}
          gridTemplateColumns={gridTemplateColumns}
        />
      ))}
      {status && (
        <p role="status" className="py-6 text-center text-sm text-gray-400">
          {status}
        </p>
      )}
      <div className="pointer-events-none sticky bottom-24 z-20 flex justify-center md:bottom-8">
        <button
          type="button"
          onClick={onHide}
          className="btn pointer-events-auto border border-white/20 bg-vinyl-700 text-white shadow-2xl hover:bg-vinyl-600"
        >
          <Icons.X /> Hide gaps
        </button>
      </div>
      {asking && (
        <AskToAdd
          group={asking}
          onClose={() => setAsking(null)}
          onAdd={() => {
            setAsking(null);
            void toggle(asking);
          }}
        />
      )}
    </div>
  );
}
