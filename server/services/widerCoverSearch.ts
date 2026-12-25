interface Album {
  releaseGroupId: string;
}

interface WiderCoverSearchDeps<T extends Album> {
  /** Searches to try in turn, each less specific than the last. */
  searches: Array<() => Promise<T[]>>;
  /** Albums already compared. */
  seen: string[];
  /** The ids of the albums whose cover looks like the photo. */
  compare: (albums: T[]) => Promise<string[]>;
}

/** Looks further and further from what the sleeve seemed to say, until a cover looks like the photo. */
export async function findByCover<T extends Album>(_deps: WiderCoverSearchDeps<T>): Promise<T[]> {
  return [];
}
