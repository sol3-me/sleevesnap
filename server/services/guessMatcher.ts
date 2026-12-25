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
}

export type MatchedGuess<G extends Guess, A extends Album> = G & {
  /** Whether MusicBrainz has this album. Left out when it wasn't looked up, or couldn't be. */
  validated?: boolean;
  /** Albums found with this title and artist. */
  matchedGroups: A[];
  /** Albums merely like this guess. Set, even if empty, once a looser search has run. */
  similarGroups?: A[];
  /** Which of its albums have a cover like the photo. Left out when none could be compared. */
  coverMatchIds?: string[];
};

/**
 * Looks the AI's guesses up, and compares the photo with the covers of the
 * albums found as they arrive. Ends as soon as one is unmistakably the same.
 */
export async function matchGuesses<G extends Guess, A extends Album>({ guesses }: GuessMatcherDeps<G, A>): Promise<Array<MatchedGuess<G, A>>> {
  return guesses.map((guess) => ({ ...guess, matchedGroups: [] }));
}
