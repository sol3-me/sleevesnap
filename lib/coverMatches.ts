import type { SearchResultGroup } from '../types';

/**
 * Puts the albums whose cover looks like the photo first. They may be among
 * the search's results, or extra ones only comparing covers brought up.
 */
export function withMatchesFirst(groups: SearchResultGroup[], matches: string[], extra: SearchResultGroup[] = []): SearchResultGroup[] {
  const isMatch = ({ releaseGroupId }: SearchResultGroup) => matches.includes(releaseGroupId);
  const isNew = ({ releaseGroupId }: SearchResultGroup) => !groups.some((group) => group.releaseGroupId === releaseGroupId);
  return [...groups.filter(isMatch), ...extra.filter((group) => isNew(group) && isMatch(group)), ...groups.filter((group) => !isMatch(group))];
}
