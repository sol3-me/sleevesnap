import { Router } from 'express';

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

export function createRecordDetailsRouter(_deps: RecordDetailsDeps): Router {
  return Router();
}
