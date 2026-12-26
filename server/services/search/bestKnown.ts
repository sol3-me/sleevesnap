/** The albums to choose from, as MusicBrainz lists them. */
export interface CreditedAlbum {
  /** How many editions it has. */
  count?: number;
  'artist-credit'?: Array<{ artist?: { id?: string } }>;
}

export function bestKnownByArtist<T extends CreditedAlbum>(_albums: T[], _artistIds: string[], _perArtist: number): Map<string, T[]> {
  return new Map();
}
