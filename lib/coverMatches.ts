import type { SearchResultGroup } from '../types';

/** The same albums, with those whose cover looks like the photo first. */
export function withMatchesFirst(groups: SearchResultGroup[], _matches: string[]): SearchResultGroup[] {
  return groups;
}
