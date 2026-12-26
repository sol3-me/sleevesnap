import { apiFetch } from '../lib/apiFetch';
import type { ListeningLinks, OwnedArtists, SimilarArtistAlbums } from '../types';

export interface Artist {
  /** MusicBrainz artist id. */
  id: string;
  name: string;
}

export const getSimilarArtists = async (artistId: string): Promise<Artist[]> => {
  const res = await apiFetch(`/api/artists/${encodeURIComponent(artistId)}/similar`);
  if (!res.ok) throw new Error(`Failed to load similar artists (${res.status})`);
  return ((await res.json()) as { artists: Artist[] }).artists;
};

/** An artist's own pages on sites that play music, where they're known. */
export const getArtistListeningLinks = async (artistId: string): Promise<ListeningLinks> => {
  const res = await apiFetch(`/api/artists/${encodeURIComponent(artistId)}/listening-links`);
  if (!res.ok) throw new Error(`Failed to load where to listen (${res.status})`);
  return ((await res.json()) as { listeningLinks: ListeningLinks }).listeningLinks;
};

/** The best-known albums by artists like an album's own, closest artist first. */
export const getSimilarAlbums = async (albumId: string): Promise<SimilarArtistAlbums[]> => {
  const res = await apiFetch(`/api/similar-albums/${encodeURIComponent(albumId)}`);
  if (!res.ok) throw new Error(`Failed to load similar albums (${res.status})`);
  return ((await res.json()) as { artists: SimilarArtistAlbums[] }).artists;
};

/** Who an album is by, or null when it's by various artists. */
export const getArtistOfAlbum = async (albumId: string): Promise<Artist | null> => {
  const res = await apiFetch(`/api/artists/of-album/${encodeURIComponent(albumId)}`);
  if (!res.ok) throw new Error(`Failed to load the album's artist (${res.status})`);
  return ((await res.json()) as { artist: Artist | null }).artist;
};

/** The artists in the collection, as far as the server has looked them up. */
export const getOwnedArtists = async (): Promise<OwnedArtists> => {
  const res = await apiFetch('/api/owned-artists');
  if (!res.ok) throw new Error(`Failed to load the collection's artists (${res.status})`);
  return (await res.json()) as OwnedArtists;
};
