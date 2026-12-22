import { Router } from 'express';
import type { CaptureWorker } from '../services/captures/captureWorker.js';
import type { BlobStorageProvider } from '../storage/BlobStorageProvider.js';

export function createCapturesRouter(_storage: BlobStorageProvider, _worker: Pick<CaptureWorker, 'kick'>): Router {
  const router = Router();
  router.use((_req, res) => {
    res.status(501).json({ error: 'Not built yet' });
  });
  return router;
}
