import { Link } from '@tanstack/react-router';
import React from 'react';
import { albumCoverUrls, albumDetails, type Album } from '../lib/albums';
import type { CardDensity } from '../lib/collectionGrid';
import { AlbumCover } from './AlbumCover';

const TEXT: Record<CardDensity, { box: string; title: string; artist: string }> = {
  small: { box: 'p-1.5', title: 'text-[11px] leading-tight line-clamp-2', artist: 'text-[10px]' },
  compact: { box: 'p-2', title: 'text-xs leading-snug line-clamp-2', artist: 'text-[11px]' },
  full: { box: 'p-3.5', title: 'text-sm truncate', artist: 'text-xs' },
};

interface AlbumCardProps {
  album: Album;
  density: CardDensity;
  /** Used instead of opening the album's page. */
  onPick?: () => void;
}

/** One album in the collection. The whole card can be pressed. */
export const AlbumCard: React.FC<AlbumCardProps> = ({ album, density, onPick }: AlbumCardProps) => {
  const text = TEXT[density];
  const className =
    'block h-full w-full overflow-hidden rounded-2xl border border-white/5 bg-vinyl-800 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-white/15 hover:shadow-xl hover:shadow-black/40';
  const contents = (
    <>
      <AlbumCover urls={albumCoverUrls(album)} className="aspect-square w-full rounded-none" />
      <div className={text.box}>
        <h3 className={`font-semibold text-white ${text.title}`} title={album.title}>{album.title}</h3>
        <p className={`mt-0.5 truncate text-gray-400 ${text.artist}`} title={album.artist}>{album.artist}</p>
        {density === 'full' && <p className="mt-1.5 truncate text-[11px] text-gray-500">{albumDetails(album)}</p>}
      </div>
    </>
  );
  return onPick ? (
    <button type="button" onClick={onPick} className={className}>
      {contents}
    </button>
  ) : (
    <Link to="/albums/$albumId" params={{ albumId: album.id }} className={className}>
      {contents}
    </Link>
  );
};
