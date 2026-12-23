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
      className="group flex h-14 w-14 shrink-0 items-center justify-center"
    >
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-colors [&_svg]:h-4 [&_svg]:w-4 ${
          isTicked ? 'border-green-500 bg-green-500 text-vinyl-950' : 'border-gray-500 text-transparent group-hover:border-gray-300'
        }`}
      >
        <Icons.Check />
      </span>
    </button>
  );
}
