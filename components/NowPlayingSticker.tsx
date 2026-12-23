const INK = 'var(--color-vinyl-950)';
const ACCENT = 'var(--color-vinyl-accent)';
const CENTRE = 29;
const POINTS = 16;

/** A circle with a wavy edge, like the promo stickers on a record's shrink wrap. */
function wavyCircle(radius: number) {
  const steps = POINTS * 12;
  const corners = Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * 2 * Math.PI;
    const reach = radius - 1.3 + 1.3 * Math.cos(angle * POINTS);
    return `${(CENTRE + reach * Math.cos(angle)).toFixed(2)} ${(CENTRE + reach * Math.sin(angle)).toFixed(2)}`;
  });
  return `M${corners.join('L')}Z`;
}

const OUTLINE = wavyCircle(29);
const EDGE = wavyCircle(27.9);

/**
 * Stuck on the cover of the album that's playing. The dark outline and white
 * edge keep it clear of any artwork. Small covers get the logo's record, as
 * the words would be too small to read.
 */
export function NowPlayingSticker({ hasWords, className = '' }: { hasWords: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 58 58" role="img" aria-label="Now playing" className={className}>
      <path d={OUTLINE} fill={INK} />
      <path d={EDGE} fill="#fff" />
      {hasWords ? (
        <>
          <path d="M5.12 24.5A24.3 24.3 0 0 1 52.88 24.5Z" fill={INK} />
          <path d="M5.12 24.5A24.3 24.3 0 1 0 52.88 24.5Z" fill={ACCENT} />
          <g textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="-0.2">
            <text x={CENTRE} y="21" fill="#fff">Now</text>
            <text x={CENTRE} y="35" fill={INK}>playing</text>
          </g>
        </>
      ) : (
        <>
          <circle cx={CENTRE} cy={CENTRE} r="23.5" fill={INK} />
          <circle cx={CENTRE} cy={CENTRE} r="16" fill={ACCENT} />
          <circle cx={CENTRE} cy={CENTRE} r="5.5" fill={INK} />
        </>
      )}
    </svg>
  );
}
