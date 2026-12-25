import { Router } from 'express';
import type { BlobStorageProvider } from '../storage/index.js';

interface CoverMatchesDeps {
  storage: BlobStorageProvider;
  /** An album's official cover, or null if it has none. */
  fetchCover: (releaseGroupId: string) => Promise<Buffer | null>;
}

export function createCoverMatchesRouter(_deps: CoverMatchesDeps): Router {
  return Router();
}
