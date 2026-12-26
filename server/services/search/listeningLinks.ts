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

export function listeningLinks(_kind: 'artist' | 'album', _relations: UrlRelation[] | undefined): ListeningLinks {
  return {};
}
