import type { ReactNode } from 'react';
import type { VinylRecord } from '../types';
import { AlbumCover } from './AlbumCover';
import { Icons } from './Icons';

export type CoverSource = NonNullable<VinylRecord['coverSource']>;

interface CoverChoiceProps {
  /** Where to look for the official artwork, best first. */
  artwork: string[];
  /** The photo that was scanned. */
  photoSrc: string;
  value: CoverSource;
  disabled?: boolean;
  onChoose: (source: CoverSource) => void;
  /** There's no official artwork to choose. */
  onNoArtwork: () => void;
}

/** Asks which picture a scanned album gets as its cover. */
export function CoverChoice({ artwork, photoSrc, value, disabled = false, onChoose, onNoArtwork }: CoverChoiceProps) {
  const option = (source: CoverSource, name: string, picture: ReactNode) => (
    <button
      type="button"
      aria-pressed={value === source}
      disabled={disabled}
      onClick={() => onChoose(source)}
      className={`flex min-w-0 items-center gap-2.5 rounded-xl border p-1.5 text-left text-sm font-semibold transition-colors ${
        value === source ? 'border-vinyl-accent bg-vinyl-accent/10 text-white' : 'border-white/15 bg-white/5 text-gray-300 hover:bg-white/10'
      }`}
    >
      <span className="relative shrink-0">
        {picture}
        {value === source && (
          <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-vinyl-accent text-vinyl-950 [&>svg]:h-4 [&>svg]:w-4">
            <Icons.Check />
          </span>
        )}
      </span>
      <span className="min-w-0">{name}</span>
    </button>
  );

  const size = 'h-12 w-12 min-[360px]:h-16 min-[360px]:w-16';
  return (
    <div role="group" aria-labelledby="cover-choice-title">
      <p id="cover-choice-title" className="mb-2 text-sm font-semibold text-white">Which cover do you want?</p>
      <div className="grid grid-cols-2 gap-2">
        {option('musicbrainz', 'Official artwork', <AlbumCover urls={artwork} className={size} onMissing={onNoArtwork} />)}
        {option('user', 'Your photo', <AlbumCover src={photoSrc} className={size} />)}
      </div>
    </div>
  );
}
