/** What a MusicBrainz search says about an album, besides its name. */
export interface Popular {
  /** How well its name matches, up to 100. */
  score?: number | string;
  /** How many editions it has. */
  count?: number;
  'secondary-types'?: string[];
}

/** Compilations and live albums, which are often bootlegs, need more editions to get as high. */
const SECONDARY_WEIGHT = 0.6;

/**
 * A query for typing a title, an artist or both in one box: every word has to
 * be in one or the other. The last word can be unfinished. Empty when there's
 * nothing to look for.
 */
export function buildQuickQuery(text: string): string {
  // Lower case matters: a capitalised OR or NOT would be read as an instruction.
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}'’.]+/gu, ' ')
    .split(' ')
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
  if (words.length === 0) return '';
  const clauses = words.map((word, i) => {
    const either = (term: string) => `releasegroup:${term} OR artist:${term}`;
    return `(${either(word)}${i === words.length - 1 ? ` OR ${either(`${word}*`)}` : ''})`;
  });
  return [...clauses, 'primarytype:(album OR ep)'].join(' AND ');
}

/**
 * MusicBrainz only ranks by name, so little-known albums called exactly what
 * was typed come first. The number of editions says how well known an album is.
 */
export function mostLikelyFirst<T extends Popular>(albums: T[]): T[] {
  const likelihood = ({ score = 0, count = 1, 'secondary-types': types = [] }: Popular) =>
    Math.log2(1 + count) * (0.5 + Number(score) / 200) * (types.length > 0 ? SECONDARY_WEIGHT : 1);
  return [...albums].sort((a, b) => likelihood(b) - likelihood(a));
}
