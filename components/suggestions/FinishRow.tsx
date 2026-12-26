import { Link } from '@tanstack/react-router';
import React from 'react';
import type { GapsRow } from '../../lib/gaps';
import { findOwnedAlbum } from '../../lib/ownedAlbum';
import type { SearchResultGroup, VinylRecord } from '../../types';
import { AlbumChips } from '../AlbumChips';

export interface FinishRowProps {
  row: GapsRow;
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
}

/** How much of an artist's work is in the collection, and the rest of it to tick off. */
export const FinishRow: React.FC<FinishRowProps> = ({ row: { id, name, missing, total }, collection, isSaving, onToggle }: FinishRowProps) => {
  const have = total - missing.filter((group) => !findOwnedAlbum(collection, group)).length;
  const isDone = have === total;
  return (
    <li className="min-w-0 rounded-2xl border border-white/5 bg-vinyl-900 p-3">
      <div className="mb-2.5 flex items-center gap-3">
        <h4 className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
          <Link to="/artists/$artistId" params={{ artistId: id }} search={{ name, page: 1 }} className="hover:underline">
            {name}
          </Link>
        </h4>
        <div aria-hidden className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-green-500 transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${(have / total) * 100}%` }}
          />
        </div>
        <span className={`shrink-0 text-xs font-semibold tabular-nums ${isDone ? 'text-green-400' : 'text-gray-400'}`}>
          {isDone ? 'All of them' : `${have} of ${total}`}
        </span>
      </div>
      <AlbumChips albums={missing} collection={collection} isSaving={isSaving} onToggle={onToggle} />
    </li>
  );
};
