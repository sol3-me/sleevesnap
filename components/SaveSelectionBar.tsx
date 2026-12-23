interface SaveSelectionBarProps {
  /** What will be saved, or what to do first. */
  summary: string;
  canSave: boolean;
  isSaving: boolean;
  onSave: () => void;
  className?: string;
}

/** Stays in view while choosing editions, so it's always clear that nothing is saved yet. */
export function SaveSelectionBar({ summary, canSave, isSaving, onSave, className = '' }: SaveSelectionBarProps) {
  return (
    <div className={`sticky z-20 flex items-center gap-3 rounded-2xl border border-white/10 bg-vinyl-900/95 p-3 shadow-xl shadow-black/50 backdrop-blur ${className}`}>
      <p aria-live="polite" className="min-w-0 flex-1 text-sm text-gray-300 line-clamp-2">
        {summary}
      </p>
      <button
        type="button"
        onClick={onSave}
        disabled={!canSave || isSaving}
        className="btn btn-main shrink-0"
      >
        {isSaving ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}
