// Mirrors ListeningLinks in types.ts.
export interface ListeningLinks {
  spotify?: string;
  bandcamp?: string;
  soundcloud?: string;
}

export interface UrlRelation {
  type?: string;
  /** The link has stopped working, or isn't theirs any more. */
  ended?: boolean;
  url?: { resource?: string };
}

type Kind = 'artist' | 'album';

/** What each site's pages look like. A single can be only a track. */
const PAGES: Record<keyof ListeningLinks, { host: RegExp; path: Record<Kind, RegExp> }> = {
  spotify: { host: /^open\.spotify\.com$/, path: { artist: /^\/artist\/\w+$/, album: /^\/album\/\w+$/ } },
  bandcamp: { host: /^[\w-]+\.bandcamp\.com$/, path: { artist: /^\/$/, album: /^\/(album|track)\/[^/]+$/ } },
  soundcloud: { host: /^soundcloud\.com$/, path: { artist: /^\/[^/]+\/?$/, album: /^\/[^/]+\/(sets\/)?[^/]+$/ } },
};
const SITES = Object.keys(PAGES) as Array<keyof ListeningLinks>;

function siteOf(kind: Kind, { ended, url }: UrlRelation): { site: keyof ListeningLinks; href: string } | undefined {
  if (ended || !url?.resource || !URL.canParse(url.resource)) return undefined;
  const page = new URL(url.resource);
  if (page.protocol === 'http:') page.protocol = 'https:';
  if (page.protocol !== 'https:') return undefined;
  const site = SITES.find((name) => PAGES[name].host.test(page.hostname) && PAGES[name].path[kind].test(page.pathname));
  return site && { site, href: page.href };
}

/**
 * Where to listen to an artist or album, from its links on MusicBrainz. An album's
 * are on its editions, which can differ, so the link most of them share is used.
 */
export function listeningLinks(kind: Kind, relations: UrlRelation[] = []): ListeningLinks {
  const found = relations.flatMap((relation) => siteOf(kind, relation) ?? []);
  const links: ListeningLinks = {};
  for (const site of SITES) {
    const hrefs = found.filter((link) => link.site === site).map(({ href }) => href);
    const times = (href: string) => hrefs.filter((other) => other === href).length;
    const [best] = hrefs.sort((a, b) => times(b) - times(a));
    if (best) links[site] = best;
  }
  return links;
}

/** The relations worth keeping, as most of an album's are to shops and databases. */
export const listeningRelations = (kind: Kind, relations: UrlRelation[] = []) => relations.filter((relation) => siteOf(kind, relation));
