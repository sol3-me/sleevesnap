export interface AlbumGenreFiller {
  /** Starts looking up missing genres in the background, if it isn't already. */
  kick(): void;
  /** Works until nothing is missing, or a lookup fails. */
  drain(): Promise<void>;
}

export function createAlbumGenreFiller(_deps: {
  fetchGenres: (releaseGroupId: string) => Promise<string[]>;
  pauseMs?: number;
}): AlbumGenreFiller {
  return { kick: () => {}, drain: async () => {} };
}
