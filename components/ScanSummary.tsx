import type { ReactNode } from 'react';
import type { ScanVisionSuggestion, SearchResultGroup } from '../types';
import { AlbumCover } from './AlbumCover';
import { Icons } from './Icons';

interface ScanSummaryProps {
  /** The user's own photo. */
  photoSrc?: string;
  onDownloadPhoto?: () => void;
  /** The album on top of the results. */
  top?: SearchResultGroup;
  /** True when the album's cover is the one in the photo. */
  isCoverMatch: boolean;
  /** What brought the album up. */
  from: 'best guess' | 'other guess' | 'search';
  /** The AI's best guess, for when there are no results. */
  guess?: ScanVisionSuggestion;
  isOwned?: boolean;
  /** What to say when there's neither an album nor a guess. */
  fallback: string;
  /** Buttons for the album. */
  children?: ReactNode;
}

/** The likeliest album for a photo, and how sure that is. The user's photo is kept apart, as it isn't proof. */
export function ScanSummary({ photoSrc, onDownloadPhoto, top, isCoverMatch, from, guess, isOwned, fallback, children }: ScanSummaryProps) {
  const album = top ?? guess;
  const year = top?.firstReleaseDate?.slice(0, 4);
  const source = { 'best guess': "AI's best guess", 'other guess': "AI's other guess", search: 'Top result' }[top ? from : 'best guess'];

  return (
    <section className={`rounded-2xl border p-3 ${isCoverMatch ? 'border-green-500/50 bg-green-500/10' : 'border-white/10 bg-vinyl-900/70'}`}>
      <div className="flex items-start gap-3">
        {top && <AlbumCover src={top.thumbnailUrl} alt="Official cover" className="h-20 w-20" />}
        <div className="min-w-0 flex-1">
          {album ? (
            <>
              <p className={`text-xs font-semibold ${isCoverMatch ? 'text-green-400' : 'text-gray-400'}`}>{isCoverMatch ? '✓ Cover match' : source}</p>
              <p className="line-clamp-2 text-sm font-semibold text-white">{album.title}</p>
              <p className="truncate text-xs text-gray-300">{[album.artist, year].filter(Boolean).join(' · ')}</p>
              {isOwned && <p className="mt-0.5 text-xs font-semibold text-gray-300">Already in your collection</p>}
            </>
          ) : (
            <p className="text-sm text-gray-300">{fallback}</p>
          )}
        </div>
        {photoSrc && (
          <figure className="shrink-0 border-l border-white/10 pl-3 text-center">
            <div className="relative">
              <img src={photoSrc} alt="" className="h-14 w-14 rounded-lg bg-vinyl-900 object-cover" />
              {onDownloadPhoto && (
                <button
                  type="button"
                  onClick={onDownloadPhoto}
                  aria-label="Download photo"
                  className="absolute -right-1 -top-1 rounded-full bg-black/60 p-1 text-white transition-colors hover:bg-black/80"
                >
                  <Icons.Download />
                </button>
              )}
            </div>
            <figcaption className="mt-1 text-[11px] text-gray-400">Your photo</figcaption>
          </figure>
        )}
      </div>
      {children && <div className="mt-3 flex items-center gap-2">{children}</div>}
    </section>
  );
}
