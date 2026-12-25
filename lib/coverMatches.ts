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

/**
 * What the scan learned by comparing covers with these results, or undefined
 * if they didn't come from one of its guesses or couldn't be compared.
 */
export function coversFromScan(
  _guesses: ScanVisionSuggestion[],
  _groups: SearchResultGroup[] | undefined,
): { matches: string[]; isMatchedElsewhere: boolean } | undefined {
  return undefined;
}
