import type { Point } from '../lib/camera';

/** Marks where the user tapped to focus. */
export function FocusRing({ at }: { at: Point | null }) {
  if (!at) return null;
  return (
    <div
      className="absolute w-16 h-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-vinyl-accent pointer-events-none"
      style={{ left: at.x, top: at.y }}
    />
  );
}
