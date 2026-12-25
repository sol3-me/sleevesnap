import type { ScanVisionSuggestion, SearchResultGroup } from '../types';

/**
 * Puts the albums whose cover looks like the photo first. They may be among
 * the search's results, or extra ones only comparing covers brought up.
 */
export function withMatchesFirst(groups: SearchResultGroup[], matches: string[], extra: SearchResultGroup[] = []): SearchResultGroup[] {
  const isMatch = ({ releaseGroupId }: SearchResultGroup) => matches.includes(releaseGroupId);
  const isNew = ({ releaseGroupId }: SearchResultGroup) => !groups.some((group) => group.releaseGroupId === releaseGroupId);
  return [...groups.filter(isMatch), ...extra.filter((group) => isNew(group) && isMatch(group)), ...groups.filter((group) => !isMatch(group))];
}

/** The guess that brought these results, if they came from one. */
export function guessBehind(guesses: ScanVisionSuggestion[], groups: SearchResultGroup[]): ScanVisionSuggestion | undefined {
  const isSame = (found: SearchResultGroup[] = []) =>
    found.length === groups.length && found.every(({ releaseGroupId }, i) => releaseGroupId === groups[i]!.releaseGroupId);
  return groups.length > 0 ? guesses.find((guess) => isSame(guess.matchedGroups) || isSame(guess.similarGroups)) : undefined;
}

export interface CoversFromScan {
  /** Which of the results have the photo's cover. Undefined when the scan didn't compare them. */
  matches?: string[];
  /** True when the scan found the photo's cover, but for another guess. */
  isMatchedElsewhere: boolean;
}

/** What the scan already knows about the covers of these results. */
export function coversFromScan(guesses: ScanVisionSuggestion[], groups: SearchResultGroup[]): CoversFromScan {
  const source = guessBehind(guesses, groups);
  return {
    matches: source?.coverMatchIds,
    isMatchedElsewhere: guesses.some((guess) => guess !== source && (guess.coverMatchIds ?? []).length > 0),
  };
}
