import { Link } from '@tanstack/react-router';
import React from 'react';
import { albumCoverUrls, albumDetails, type Album } from '../lib/albums';
import type { CardDensity } from '../lib/collectionGrid';
import { AlbumCover } from './AlbumCover';
import { Icons } from './Icons';
import { NowPlayingSticker } from './NowPlayingSticker';

const TEXT: Record<Exclude<CardDensity, 'cover'>, { box: string; title: string; artist: string }> = {
  small: { box: 'p-1.5', title: 'text-[11px] leading-tight line-clamp-2', artist: 'text-[10px]' },
  compact: { box: 'p-2', title: 'text-xs leading-snug line-clamp-2', artist: 'text-[11px]' },
  full: { box: 'p-3.5', title: 'text-sm truncate', artist: 'text-xs' },
};

interface AlbumCardProps {
  album: Album;
  density: CardDensity;
  /** One of its pressings is on the player. */
  isPlaying?: boolean;
  /** Left out while there's no shelf to show it on. */
  onShowOnShelf?: () => void;
}

/** One album in the collection. Pressing it opens the album's page. */
export const AlbumCard: React.FC<AlbumCardProps> = ({ album, density, isPlaying = false, onShowOnShelf }: AlbumCardProps) => {
  const text = density === 'cover' ? null : TEXT[density];
  const isFull = density === 'full';
  // With no words on the card, the link has to say which album it is.
  const name = text ? undefined : `${album.title} by ${album.artist}`;
  return (
    <div className="group relative h-full">
      <Link
        to="/albums/$albumId"
        params={{ albumId: album.id }}
        aria-label={name}
        title={name}
        className={`block h-full w-full overflow-hidden text-left ${
          text ? 'panel transition-colors hover:border-white/25' : 'rounded-md transition-opacity hover:opacity-80'
        }`}
      >
        <div className="relative">
          <AlbumCover urls={albumCoverUrls(album)} className="aspect-square w-full rounded-none" />
          {isPlaying && (
            <NowPlayingSticker
              hasWords={isFull}
              className={`absolute ${isFull ? 'right-1.5 top-1.5 w-[clamp(58px,28%,84px)]' : text ? 'right-1 top-1 w-7' : 'right-0.5 top-0.5 w-5'}`}
            />
          )}
        </div>
        {text && (
          <div className={text.box}>
            <h3 className={`font-semibold text-white ${text.title}`} title={album.title}>{album.title}</h3>
            <p className={`mt-0.5 truncate text-gray-400 ${text.artist}`} title={album.artist}>{album.artist}</p>
            {isFull && <p className="mt-1.5 truncate text-[11px] text-gray-500">{albumDetails(album)}</p>}
          </div>
        )}
      </Link>
      {onShowOnShelf && (
        // Over the cover, but beside the link rather than inside it. On a touch screen it would
        // always show, and hide most of a small cover, so there covers without words go without it.
        <div className={`pointer-events-none absolute inset-x-0 top-0 aspect-square ${text ? '' : 'hidden [@media(hover:hover)]:block'}`}>
          <button
            type="button"
            aria-label={`Show ${album.title} on the shelf`}
            title="Show on the shelf"
            onClick={onShowOnShelf}
            // With a mouse it waits until you point at the card, to leave the artwork clear.
            // `before` makes it easier to hit than it looks.
            className={`pointer-events-auto absolute flex items-center justify-center rounded-full border border-white/25 bg-vinyl-950/80 text-white transition-[opacity,background-color] before:absolute before:-inset-1 hover:bg-vinyl-950 focus-visible:opacity-100 [@media(hover:hover)]:not-focus-visible:not-group-hover:opacity-0 ${
              isFull ? 'bottom-2 right-2 h-9 w-9' : 'bottom-1 right-1 h-7 w-7 [&>svg]:h-3.5 [&>svg]:w-3.5'
            }`}
          >
            <Icons.Shelf />
          </button>
        </div>
      )}
    </div>
  );
};
