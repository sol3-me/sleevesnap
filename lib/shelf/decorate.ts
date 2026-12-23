import { ORNAMENTS } from './artwork';
import { DECORATIONS, type DecorationSet } from './looks';
import { randomFor } from './random';
import type { ShelfSettings } from './settings';

// In this order, so "synth-pop" is electronic, "pop rock" is pop and "blues rock" is rock.
const GENRE_WORDS: Array<[DecorationSet, RegExp]> = [
  ['metal', /metal|grindcore|djent/],
  ['electronic', /electro|techno|house\b|trance|synth|ambient|dubstep|drum and bass|jungle|\bidm\b|\bedm\b|downtempo|trip hop/],
  ['pop', /\bpop|disco|hip hop|\brap\b|funk/],
  ['rock', /rock|punk|grunge|indie|britpop|shoegaze|emo\b/],
  ['classical', /classical|baroque|orchestra|symphon|opera|choral|chamber|romantic/],
  ['jazz', /jazz|soul|blues|swing|bossa|bebop|r&b|motown/],
];

/** The decorations that suit an album, from its genres, strongest first. */
export function decorationsForGenres(genres: string[] | undefined): DecorationSet {
  for (const genre of genres ?? []) {
    const match = GENRE_WORDS.find(([, words]) => words.test(genre.toLowerCase()));
    if (match) return match[0];
  }
  return 'living';
}

/** Picks a decoration for each spot. A small collection gets the living room; a bigger one shows its owner's taste. */
export function chooseDecorations(
  spots: string[],
  albumGenres: Array<string[] | undefined>,
  { decorFrom, decorSeed, picks }: Pick<ShelfSettings, 'decorFrom' | 'decorSeed' | 'picks'>,
): Map<string, string> {
  const followsTaste = Math.min(0.9, Math.max(0, (albumGenres.length - 8) / 90));
  const recent: string[] = [];
  const chosen = new Map<string, string>();
  for (const spot of spots) {
    const random = randomFor(`${spot}/${decorSeed}`);
    const showsTaste = random() < followsTaste;
    const genres = albumGenres[Math.floor(random() * albumGenres.length)];
    const roll = random();

    const automatic = showsTaste ? decorationsForGenres(genres) : 'living';
    const set: readonly string[] = DECORATIONS[decorFrom === 'auto' ? automatic : decorFrom].items;
    const fresh = set.filter((item) => !recent.includes(item));
    const options = fresh.length > 0 ? fresh : set;
    const item = Object.hasOwn(ORNAMENTS, picks[spot] ?? '') ? picks[spot] : options[Math.floor(roll * options.length)];
    chosen.set(spot, item);
    recent.unshift(item);
    recent.length = Math.min(recent.length, 3);
  }
  return chosen;
}
