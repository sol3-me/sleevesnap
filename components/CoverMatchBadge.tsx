/** Marks an album whose official cover looks like the user's photo. */
export function CoverMatchBadge() {
  return (
    <span className="shrink-0 rounded-full border border-green-500/20 bg-green-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-green-400">
      Cover match
    </span>
  );
}
