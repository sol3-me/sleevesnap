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
export async function findByCover<T extends Album>({ searches, seen, compare }: WiderCoverSearchDeps<T>): Promise<T[]> {
  const compared = new Set(seen);
  let failure: unknown;
  let failed = 0;
  for (const search of searches) {
    let albums: T[];
    try {
      albums = (await search()).filter(({ releaseGroupId }) => !compared.has(releaseGroupId));
    } catch (err) {
      failure = err;
      failed++;
      continue;
    }
    if (albums.length === 0) continue;
    for (const { releaseGroupId } of albums) compared.add(releaseGroupId);
    const matches = await compare(albums);
    if (matches.length > 0) return albums.filter(({ releaseGroupId }) => matches.includes(releaseGroupId));
  }
  if (failed > 0 && failed === searches.length) throw failure;
  return [];
}
