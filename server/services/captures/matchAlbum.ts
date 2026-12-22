import type { VisionScanResult } from '../visionProvider/index.js';

/** An album as MusicBrainz search returns it (a release group). */
export interface CaptureGroup {
  releaseGroupId: string;
  title: string;
  artist: string;
  firstReleaseDate?: string;
  secondaryTypes?: string[];
  releaseGroupUrl: string;
  thumbnailUrl?: string;
  primaryType?: string;
}

/** The same "high" tier the scanner shows (see lib/aiGuessFields.ts). */
const READY_CONFIDENCE = 0.85;

/** Letters and digits only, so "AC/DC" equals "ACDC" and "The Beatles" equals "Beatles". */
function normalize(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .trim()
    .replace(/^the\s+(?=\S)/, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** Names with nothing left to compare, such as "()", never count as equal. */
function sameName(a: string, b: string): boolean {
  const normalized = normalize(a);
  return normalized !== '' && normalized === normalize(b);
}

/**
 * The one album a guess certainly means, or null when a person should choose:
 * the AI was unsure, nothing matches exactly, or several albums share the name.
 */
export function findConfidentMatch(guess: VisionScanResult, groups: CaptureGroup[]): CaptureGroup | null {
  if (guess.confidence < READY_CONFIDENCE) return null;
  const matches = groups.filter((g) => sameName(g.artist, guess.artist) && sameName(g.title, guess.title));
  // A title track's single shares the album's name, and the album is the likelier sleeve.
  const candidates = matches.length > 1 ? matches.filter((g) => g.primaryType !== 'Single') : matches;
  return candidates.length === 1 ? candidates[0] : null;
}
