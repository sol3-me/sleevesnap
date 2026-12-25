interface CoverSearchStatusProps {
  state: 'comparing' | 'widening' | 'matched' | 'none';
  /** Offers to correct the title, where there's one to correct. */
  onEditTitle?: () => void;
}

const MESSAGE = {
  comparing: 'Comparing covers with your photo…',
  widening: 'Looking further for a cover like yours. This can take a while…',
  none: "Couldn't find a cover like yours. Check the names against the sleeve.",
};

/** How comparing covers with the user's photo is going. */
export function CoverSearchStatus({ state, onEditTitle }: CoverSearchStatusProps) {
  if (state === 'matched') return null;
  return (
    <div role="status" className="flex items-center gap-2 px-1 text-sm text-gray-300">
      {state !== 'none' && (
        <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-vinyl-accent border-t-transparent" />
      )}
      <span className="flex-1">{MESSAGE[state]}</span>
      {onEditTitle && state !== 'comparing' && (
        <button type="button" onClick={onEditTitle} className="btn-small btn-quiet shrink-0">Edit the title</button>
      )}
    </div>
  );
}
