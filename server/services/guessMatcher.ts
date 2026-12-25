import { logWarn } from '../logger.js';
import { coversThatMatch, isUnmistakable } from './coverMatch.js';

interface Guess {
  confidence: number;
}

interface Album {
  releaseGroupId: string;
}

interface GuessMatcherDeps<G extends Guess, A extends Album> {
  guesses: G[];
  /** How many of the guesses to look up, surest first. */
  searchLimit: number;
  /** Albums with the guess's title and artist. */
  search: (guess: G) => Promise<A[]>;
  /** Albums merely like the guess. */
  searchSimilar: (guess: G) => Promise<A[]>;
  /** How many details an album's cover shares with the photo, or null if it couldn't be compared. */
  compare: (releaseGroupId: string) => Promise<number | null>;
  /** Called whenever another guess has been looked up, or another cover compared. */
  onProgress?: (progress: { checked: number; compared: number; loosening?: boolean }) => void;
  requestId?: string;
}

/** Albums can share a cover, so once one matches, the others found with it get this long to be compared too. */
const LAST_CALL_MS = 500;

/** What looking a guess up brought. */
interface Findings<A extends Album> {
  /** Whether MusicBrainz has this album. Left out when it wasn't looked up, or couldn't be. */
  validated?: boolean;
  /** Albums found with this title and artist. */
  matchedGroups: A[];
  /** Albums merely like this guess. Set, even if empty, once a looser search has run. */
  similarGroups?: A[];
  /** Which of its albums have a cover like the photo. Left out when none could be compared. */
  coverMatchIds?: string[];
}

export type MatchedGuess<G extends Guess, A extends Album> = G & Findings<A>;

/**
 * Looks the AI's guesses up, and compares the photo with the covers of the
 * albums found as they arrive. Ends as soon as one is unmistakably the same.
 */
export async function matchGuesses<G extends Guess, A extends Album>({
  guesses,
  searchLimit,
  search,
  searchSimilar,
  compare,
  onProgress = () => {},
  requestId = '',
}: GuessMatcherDeps<G, A>): Promise<Array<MatchedGuess<G, A>>> {
  const results = new Map<G, Findings<A>>(guesses.map((guess) => [guess, { matchedGroups: [] }]));
  // MusicBrainz takes about one search a second, so the likeliest go first.
  const surestFirst = [...guesses].sort((a, b) => b.confidence - a.confidence).slice(0, searchLimit);
  const comparisons = new Map<string, Promise<void>>();
  const shared = new Map<string, number>();
  const progress = { checked: 0, compared: 0 };
  let isOver = false;
  const report = (more: { loosening?: boolean } = {}) => {
    if (!isOver) onProgress({ ...progress, ...more });
  };

  let endEarly = () => {};
  const unmistakable = new Promise<void>((resolve) => (endEarly = resolve));

  const compareCovers = async (albums: A[]) => {
    const batch = albums.map(({ releaseGroupId: id }) => {
      const comparison =
        comparisons.get(id) ??
        compare(id).then((details) => {
          if (details === null || isOver) return;
          shared.set(id, details);
          progress.compared += 1;
          report();
        });
      comparisons.set(id, comparison);
      return comparison.then(() => {
        if (!isUnmistakable(shared.get(id) ?? 0)) return;
        const lastCall = new Promise((resolve) => setTimeout(resolve, LAST_CALL_MS));
        void Promise.race([Promise.all(batch.filter((other) => other !== comparison)), lastCall]).then(endEarly);
      });
    });
    await Promise.all(batch);
  };

  const matches = () => coversThatMatch(Array.from(shared, ([id, details]) => ({ id, shared: details })));

  const lookUpAll = async () => {
    await Promise.all(
      surestFirst.map(async (guess) => {
        let albums: A[];
        try {
          albums = await search(guess);
        } catch (err) {
          logWarn('scan', requestId, 'Searching for a guess failed, leaving it unchecked', { error: String(err) });
          return;
        } finally {
          progress.checked += 1;
          report();
        }
        if (isOver) return;
        Object.assign(results.get(guess)!, { validated: albums.length > 0, matchedGroups: albums });
        await compareCovers(albums);
      }),
    );
    // Without any covers to go by, an album found by name is the best there is.
    const surest = surestFirst[0];
    const isFound = surestFirst.some((guess) => results.get(guess)!.validated);
    const isUnchecked = surest && results.get(surest)!.validated === undefined;
    if (!surest || matches().length > 0 || (isFound ? shared.size === 0 : isUnchecked)) return;
    report({ loosening: true });
    try {
      const similar = await searchSimilar(surest);
      if (isOver) return;
      results.get(surest)!.similarGroups = similar;
      await compareCovers(similar);
    } catch (err) {
      logWarn('scan', requestId, 'Searching for similar albums failed', { error: String(err) });
    }
  };

  await Promise.race([unmistakable, lookUpAll()]);
  isOver = true;

  const matched = matches();
  return guesses.map((guess) => {
    const result = results.get(guess)!;
    const ids = [...result.matchedGroups, ...(result.similarGroups ?? [])].map(({ releaseGroupId }) => releaseGroupId);
    const isCompared = ids.some((id) => shared.has(id));
    return { ...guess, ...result, ...(isCompared && { coverMatchIds: ids.filter((id) => matched.includes(id)) }) };
  });
}
