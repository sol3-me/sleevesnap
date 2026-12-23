interface Place {
  pathname: string;
  href: string;
  search: { highlight?: unknown; customise?: unknown };
  state: { __TSR_key?: string };
}

/** Pages with the same key share a scroll position. */
export function scrollPlaceOf({ href, state }: Place): string {
  return state.__TSR_key ?? href;
}
