import { apiFetch } from '../lib/apiFetch';

export interface SimilarArtist {
  /** MusicBrainz artist id. */
  id: string;
  name: string;
}

export const getSimilarArtists = async (artistId: string): Promise<SimilarArtist[]> => {
  const res = await apiFetch(`/api/artists/${encodeURIComponent(artistId)}/similar`);
  if (!res.ok) throw new Error(`Failed to load similar artists (${res.status})`);
  return ((await res.json()) as { artists: SimilarArtist[] }).artists;
};
