/** The albums to choose from, as MusicBrainz lists them. */
export interface CreditedAlbum {
  /** How many editions it has. */
  count?: number;
  'artist-credit'?: Array<{ artist?: { id?: string } }>;
}

/** A few albums by each artist, best known first. MusicBrainz has no sales or plays, but a classic keeps being released again. */
export function bestKnownByArtist<T extends CreditedAlbum>(albums: T[], artistIds: string[], perArtist: number): Map<string, T[]> {
  const mostEditionsFirst = [...albums].sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
  return new Map(
    artistIds.map((id) => [id, mostEditionsFirst.filter((album) => album['artist-credit']?.[0]?.artist?.id === id).slice(0, perArtist)]),
  );
}
