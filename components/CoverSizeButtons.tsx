import { nextCardSize, type CardSize } from '../lib/collectionGrid';
import { Icons } from './Icons';

interface CoverSizeButtonsProps {
  size: CardSize;
  onChange: (size: CardSize) => void;
}

/** Makes the covers a step smaller or bigger. */
export function CoverSizeButtons({ size, onChange }: CoverSizeButtonsProps) {
  const button = (label: string, icon: any, next: CardSize | undefined) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={!next}
      onClick={() => next && onChange(next)}
      className="flex h-11 w-10 items-center justify-center rounded-full text-white transition-colors enabled:hover:bg-white/10 disabled:opacity-30 md:w-11"
    >
      {icon}
    </button>
  );
  return (
    <div role="group" aria-label="Cover size" className="flex shrink-0 rounded-full bg-white/5">
      {button('Smaller covers', <Icons.ZoomOut />, nextCardSize(size, -1))}
      {button('Bigger covers', <Icons.ZoomIn />, nextCardSize(size, 1))}
    </div>
  );
}
