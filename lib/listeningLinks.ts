import type { ListeningLinks } from '../types';

export interface ListenOption {
  label: string;
  url: string;
}

/**
 * Where an artist or album can be listened to. "Listen on" opens its own page, and
 * "Find on" a search for it. SoundCloud has no search here, as it's mostly remixes
 * and fans' uploads.
 */
export function listenOptions(kind: 'artist' | 'album', name: string, links: ListeningLinks): ListenOption[] {
  const wanted = encodeURIComponent(name.trim());
  const option = (site: string, page: string | undefined, search?: string): ListenOption[] => {
    if (page) return [{ label: `Listen on ${site}`, url: page }];
    return search && wanted ? [{ label: `Find on ${site}`, url: search }] : [];
  };
  return [
    ...option('Spotify', links.spotify, `https://open.spotify.com/search/${wanted}`),
    // "b" is for bands.
    ...option('Bandcamp', links.bandcamp, `https://bandcamp.com/search?q=${wanted}&item_type=${kind === 'artist' ? 'b' : 'a'}`),
    ...option('SoundCloud', links.soundcloud),
  ];
}
