interface Place {
  pathname: string;
  href: string;
  search: { highlight?: unknown; customise?: unknown };
  state: { __TSR_key?: string };
}

/**
 * Pages with the same key share a scroll position. The collection has one, so
 * leaving an album by its link or the Back button returns you to its cover.
 */
export function scrollPlaceOf({ pathname, href, search, state }: Place): string {
  if (pathname === '/' && !search.highlight && !search.customise) return pathname;
  return state.__TSR_key ?? href;
}
