import type { ScanVisionSuggestion } from '../types';

export interface GuessFieldsValue {
  title: string;
  artist: string;
  year: string;
  label: string;
}

/** What came of looking a guess up: an album with the photo's cover, an album with that name, or neither. */
export type GuessStanding = 'matched' | 'found' | 'unknown';

export interface FieldAlternate {
  value: string;
  confidence: number;
  validated?: boolean;
  coverMatchIds?: string[];
}

type LookedUpGuess = Pick<ScanVisionSuggestion, 'confidence' | 'validated' | 'coverMatchIds'>;

function standingOf({ validated, coverMatchIds }: LookedUpGuess): GuessStanding {
  if (coverMatchIds?.length) return 'matched';
  return validated ? 'found' : 'unknown';
}

/**
 * What to say about a guess. The AI rates itself and can be certain of an album
 * that isn't the one in the photo, so how sure it was is only ever words, and
 * what came of the guess decides how it looks.
 */
export function guessBadge(guess: LookedUpGuess): { standing: GuessStanding; label: string } {
  const standing = standingOf(guess);
  const outcome = { matched: 'Cover match', found: 'On MusicBrainz', unknown: guess.validated === false && 'Not found' }[standing];
  const sureness = `AI ${Math.round((guess.confidence ?? 0) * 100)}% sure`;
  return { standing, label: [outcome, sureness].filter(Boolean).join(' · ') };
}

/**
 * The form after an edit. Correcting the AI's title means its year belongs to
 * some other album, so that goes too, unless the user has changed it.
 */
export function applyFieldEdit(
  previous: GuessFieldsValue,
  next: GuessFieldsValue,
  guesses: ScanVisionSuggestion[],
): GuessFieldsValue {
  const isCorrection = next.title !== previous.title && guesses.some((guess) => guess.title === previous.title);
  const isGuessedYear = next.year === previous.year && guesses.some((guess) => guess.year === previous.year);
  return isCorrection && isGuessedYear ? { ...next, year: '' } : next;
}

const STANDINGS: GuessStanding[] = ['matched', 'found', 'unknown'];

/**
 * Orders guesses by what came of them, then by how sure the AI was. A guess
 * that found an album beats a surer one that didn't: the AI confidently
 * misreading label text as an album title is exactly what looking it up is
 * meant to catch. Stable for ties. Does not mutate the input.
 */
export function rankGuesses(guesses: ScanVisionSuggestion[]): ScanVisionSuggestion[] {
  const rank = (guess: ScanVisionSuggestion) => STANDINGS.indexOf(standingOf(guess));
  return guesses.slice().sort((a, b) => rank(a) - rank(b) || (b.confidence ?? 0) - (a.confidence ?? 0));
}

/** The guess that should auto-fill the search fields, or undefined when there are none. */
export function bestGuess(guesses: ScanVisionSuggestion[]): ScanVisionSuggestion | undefined {
  return rankGuesses(guesses)[0];
}

/** Maps a guess onto the four search fields (label is never guessed by the AI). */
export function guessToFields(guess: ScanVisionSuggestion): GuessFieldsValue {
  return {
    title: guess.title,
    artist: guess.artist,
    year: guess.year ?? '',
    label: '',
  };
}

/**
 * Alternate values for one field, drawn from the other guesses: deduplicated,
 * excluding the current value, ordered by guess rank.
 */
export function fieldAlternates(
  guesses: ScanVisionSuggestion[],
  key: 'title' | 'artist' | 'year',
  currentValue: string,
): FieldAlternate[] {
  const byValue = new Map<string, FieldAlternate>();
  // Best first, so the first guess with a value is the strongest one with it.
  for (const guess of rankGuesses(guesses)) {
    const value = guess[key]?.trim();
    if (!value || value === currentValue || byValue.has(value)) continue;
    const { confidence, validated, coverMatchIds } = guess;
    byValue.set(value, { value, confidence: confidence ?? 0, validated, coverMatchIds });
  }
  return [...byValue.values()];
}
