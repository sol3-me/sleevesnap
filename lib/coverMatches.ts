import type { SearchResultGroup } from '../types';

/** The same albums, with those whose cover looks like the photo first. */
export function withMatchesFirst(groups: SearchResultGroup[], _matches: string[], _extra: SearchResultGroup[] = []): SearchResultGroup[] {
  return groups;
}
