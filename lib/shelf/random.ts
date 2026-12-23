/** Numbers from 0 to 1 that look random but are always the same for the same seed. */
export const seededRandom = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** The same text always gives the same numbers, so nothing moves about between visits. */
export function randomFor(text: string): () => number {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 2246822519);
  hash ^= hash >>> 13;
  const next = seededRandom(((hash >>> 0) % 2147483645) + 1);
  next();
  next();
  return next;
}
