import { Link } from '@tanstack/react-router';
import React from 'react';
import type { Album } from '../../lib/albums';
import type { CardDensity } from '../../lib/collectionGrid';
import { gapsThatFit, type GapsRow } from '../../lib/gaps';
import type { SearchResultGroup } from '../../types';
import { AlbumCard } from '../AlbumCard';

export interface ArtistGapsProps {
  row: GapsRow;
  /** Draws an owned album, or nothing if it's no longer in the collection. */
  drawOwned: (albumId: string) => any;
  isOwned: (group: SearchResultGroup) => boolean;
  isSaving: (group: SearchResultGroup) => boolean;
  density: CardDensity;
  perRow: number;
  isOpen: boolean;
  onOpen: () => void;
  onAsk: (group: SearchResultGroup) => void;
  gridClassName: string;
  gridTemplateColumns: string;
}

/** An album that isn't owned, to be drawn like the ones that are. */
function asAlbum({ releaseGroupId: id, artist, title, firstReleaseDate, thumbnailUrl }: SearchResultGroup): Album {
  const cover = { id, artist, title, thumbnailUrl, releaseGroupId: id, dateAdded: 0 };
  return { id, artist, title, year: firstReleaseDate?.slice(0, 4), dateAdded: 0, cover, records: [cover] };
}

/** An artist's albums, with the missing ones faded after the owned. One that gets added lights up where it is. */
export const ArtistGaps: React.FC<ArtistGapsProps> = ({
  row: { id, name, ownedIds, missing, total },
  drawOwned,
  isOwned,
  isSaving,
  density,
  perRow,
  isOpen,
  onOpen,
  onAsk,
  gridClassName,
  gridTemplateColumns,
}: ArtistGapsProps) => {
  const have = total - missing.filter((group) => !isOwned(group)).length;
  const shown = isOpen ? missing : missing.slice(0, gapsThatFit(ownedIds.length, missing.length, perRow));
  const rest = missing.length - shown.length;
  const isTiny = density === 'cover';
  const corners = isTiny ? 'rounded-md' : 'rounded-2xl';
  return (
    <section aria-label={name} className="mb-6">
      <h3 className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-white">
        <Link to="/artists/$artistId" params={{ artistId: id }} search={{ name, page: 1 }} className="truncate hover:underline">
          {name}
        </Link>
        <span className={`shrink-0 text-xs font-medium ${have === total ? 'text-green-400' : 'text-gray-400'}`}>
          {have === total ? 'All of them' : `${have} of ${total}`}
        </span>
      </h3>
      <div data-gaps-grid className={`grid ${gridClassName}`} style={{ gridTemplateColumns }}>
        {ownedIds.map(drawOwned)}
        {shown.map((group) =>
          isOwned(group) ? (
            drawOwned(group.releaseGroupId)
          ) : (
            <div key={group.releaseGroupId} className="group relative">
              <div
                inert
                className={`h-full grayscale transition-opacity group-hover:opacity-60 ${isSaving(group) ? 'animate-pulse' : 'opacity-35'}`}
              >
                <AlbumCard album={asAlbum(group)} density={density} />
              </div>
              <button
                type="button"
                aria-label={`Add ${group.title}`}
                title={group.title}
                disabled={isSaving(group)}
                onClick={() => onAsk(group)}
                className={`absolute inset-0 border border-dashed border-white/40 transition-colors hover:border-white ${corners}`}
              />
            </div>
          ),
        )}
        {rest > 0 && (
          <button
            type="button"
            aria-label={`Show ${rest} more by ${name}`}
            onClick={onOpen}
            className={`flex min-h-full flex-col items-center justify-center bg-white/5 text-white transition-colors hover:bg-white/10 ${corners} ${isTiny ? 'aspect-square' : ''}`}
          >
            <span className={`font-bold ${isTiny ? 'text-xs' : 'text-lg'}`}>+{rest}</span>
            {!isTiny && <span className="text-xs text-gray-400">more</span>}
          </button>
        )}
      </div>
    </section>
  );
};
