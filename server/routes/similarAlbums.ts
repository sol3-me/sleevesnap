import { Router } from 'express';
import type { SimilarArtistAlbums } from '../services/similarAlbums.js';

export function createSimilarAlbumsRouter(_similarTo: (albumId: string) => Promise<SimilarArtistAlbums[]>): Router {
  return Router();
}
