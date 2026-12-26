import type { CardDensity } from '../../lib/collectionGrid';
import { Icons } from '../Icons';

/** The same measurements as AlbumCard, so the tile lines up with the covers beside it. */
const LOOK: Record<CardDensity, { plus: string; box?: string; title?: string; note?: string }> = {
  cover: { plus: 'h-7 w-7 [&>svg]:h-4 [&>svg]:w-4' },
  small: { plus: 'h-10 w-10', box: 'p-1.5', title: 'text-[11px] leading-tight', note: 'text-[10px]' },
  compact: { plus: 'h-10 w-10', box: 'p-2', title: 'text-xs leading-snug', note: 'text-[11px]' },
  full: { plus: 'h-14 w-14', box: 'p-3.5', title: 'text-sm', note: 'text-xs' },
};

/** Comes after the last cover, to ask for more. */
export function AddTile({ density, onAdd }: { density: CardDensity; onAdd: () => void }) {
  const { plus, box, title, note } = LOOK[density];
  return (
    <button
      type="button"
      aria-label="Add another record"
      title="Add another record"
      onClick={onAdd}
      className={`flex h-full w-full flex-col border border-dashed border-white/35 text-left text-white transition-colors hover:border-white hover:bg-white/5 ${box ? 'rounded-2xl' : 'rounded-md'}`}
    >
      <span className="flex aspect-square w-full items-center justify-center">
        <span className={`flex items-center justify-center rounded-full bg-white text-vinyl-950 ${plus}`}>
          <Icons.Plus />
        </span>
      </span>
      {box && (
        <span className={`block w-full ${box}`}>
          <span className={`block font-semibold ${title}`}>Got more?</span>
          <span className={`mt-0.5 block truncate text-gray-400 ${note}`}>Add a record</span>
        </span>
      )}
    </button>
  );
}
