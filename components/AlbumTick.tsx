import { Icons } from './Icons';

interface AlbumTickProps {
  title: string;
  isOwned: boolean;
  isSaving: boolean;
  onToggle: () => void;
}

/** One tap to say you have an album. */
export function AlbumTick({ title, isOwned, isSaving, onToggle }: AlbumTickProps) {
  // Show the new state while it saves, so ticking down a list feels instant.
  const isTicked = isOwned !== isSaving;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isTicked}
      aria-label={`I have ${title}`}
      disabled={isSaving}
      onClick={onToggle}
      className={`flex w-full items-center justify-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition-colors sm:min-w-[150px] ${
        isTicked
          ? 'border-green-500/40 bg-green-500/15 text-green-400 hover:bg-green-500/25'
          : 'border-white/15 bg-white/5 text-gray-200 hover:bg-white/10'
      }`}
    >
      <span
        aria-hidden="true"
        className={`flex h-4 w-4 items-center justify-center rounded-full border ${isTicked ? 'border-green-400 bg-green-500 text-vinyl-950' : 'border-gray-400'}`}
      >
        {isTicked && <Icons.Check />}
      </span>
      {isTicked ? 'Got it' : 'I have this'}
    </button>
  );
}
