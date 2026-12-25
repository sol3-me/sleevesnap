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

/** One album in the collection. Pressing it opens the album's page, except when it's only a cover. */
export const AlbumCard: React.FC<AlbumCardProps> = ({ album, density, isPlaying = false, onShowOnShelf }: AlbumCardProps) => {
  if (density === 'cover') return <CoverCard album={album} isPlaying={isPlaying} onShowOnShelf={onShowOnShelf} />;
  const text = TEXT[density];
  const isFull = density === 'full';
  return (
    <div className="group relative h-full">
      <Link
        to="/albums/$albumId"
        params={{ albumId: album.id }}
        className="block h-full w-full overflow-hidden panel text-left transition-colors hover:border-white/25"
      >
        <div className="relative">
          <AlbumCover urls={albumCoverUrls(album)} className="aspect-square w-full rounded-none" />
          {isPlaying && (
            <NowPlayingSticker
              hasWords={isFull}
              className={`absolute ${isFull ? 'right-1.5 top-1.5 w-[clamp(58px,28%,84px)]' : 'right-1 top-1 w-7'}`}
            />
          )}
        </div>
        <div className={text.box}>
          <h3 className={`font-semibold text-white ${text.title}`} title={album.title}>{album.title}</h3>
          <p className={`mt-0.5 truncate text-gray-400 ${text.artist}`} title={album.artist}>{album.artist}</p>
          {isFull && <p className="mt-1.5 truncate text-[11px] text-gray-500">{albumDetails(album)}</p>}
        </div>
      </Link>
      {onShowOnShelf && (
        // Over the cover, but beside the link rather than inside it.
        <div className="pointer-events-none absolute inset-x-0 top-0 aspect-square">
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

/**
 * A cover too small for words or a second button. Pressing it pulls the record out on the
 * shelf, which says what it is and links to its page. Without a shelf it opens the page itself.
 */
function CoverCard({ album, isPlaying, onShowOnShelf }: Omit<AlbumCardProps, 'density'>) {
  const name = `${album.title} by ${album.artist}`;
  const look = 'relative block w-full overflow-hidden rounded-md transition-opacity hover:opacity-80';
  const cover = (
    <>
      <AlbumCover urls={albumCoverUrls(album)} className="aspect-square w-full rounded-none" />
      {isPlaying && <NowPlayingSticker hasWords={false} className="absolute right-0.5 top-0.5 w-5" />}
    </>
  );
  return onShowOnShelf ? (
    <button type="button" aria-label={`Show ${name} on the shelf`} title={name} onClick={onShowOnShelf} className={look}>
      {cover}
    </button>
  ) : (
    <Link to="/albums/$albumId" params={{ albumId: album.id }} aria-label={name} title={name} className={look}>
      {cover}
    </Link>
  );
}
