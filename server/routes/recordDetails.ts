import { Router } from 'express';
import { db } from '../db.js';
import { logWarn, newRequestId } from '../logger.js';

export interface Song {
  number: string;
  disc: number;
  title: string;
  seconds?: number;
}

export interface RecordDetails {
  songs: Song[];
  label?: string;
  catalogNumber?: string;
  barcode?: string;
}

/** The exact edition when it's known, otherwise only the album. */
export type DetailsSource = { releaseId: string } | { releaseGroupId: string };

interface RecordDetailsDeps {
  /** Null if MusicBrainz no longer has it. Throws if it should be tried again. */
  fetchDetails: (source: DetailsSource) => Promise<RecordDetails | null>;
}

export function createRecordDetailsRouter({ fetchDetails }: RecordDetailsDeps): Router {
  const router = Router();

  // GET /api/records/:id/details – the songs and label of an owned record.
  // Releases rarely change, so each is only ever looked up once.
  router.get('/:id/details', async (req, res) => {
    const record = db
      .prepare('SELECT musicbrainz_id, release_group_id FROM collection WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user?.uid) as { musicbrainz_id: string | null; release_group_id: string | null } | undefined;
    if (!record) {
      res.status(404).json({ error: 'Record not found' });
      return;
    }
    const mbid = record.musicbrainz_id ?? record.release_group_id;
    if (!mbid) {
      res.json({ songs: [] });
      return;
    }

    const saved = db.prepare('SELECT details FROM record_details WHERE mbid = ?').get(mbid) as { details: string } | undefined;
    if (saved) {
      res.json(JSON.parse(saved.details));
      return;
    }
    try {
      const details = (await fetchDetails(record.musicbrainz_id ? { releaseId: mbid } : { releaseGroupId: mbid })) ?? { songs: [] };
      db.prepare('INSERT OR REPLACE INTO record_details (mbid, details, fetched_at) VALUES (?, ?, ?)').run(
        mbid,
        JSON.stringify(details),
        Date.now(),
      );
      res.json(details);
    } catch (err) {
      logWarn('record-details', newRequestId(), 'Lookup failed', { error: String(err) });
      res.status(502).json({ error: 'The songs could not be loaded' });
    }
  });

  return router;
}
