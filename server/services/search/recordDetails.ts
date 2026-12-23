import type { RecordDetails } from '../../routes/recordDetails.js';

export interface MusicBrainzReleaseDetails {
  barcode?: string | null;
  'label-info'?: Array<{ 'catalog-number'?: string | null; label?: { name?: string } | null }>;
  media?: Array<{
    position?: number;
    format?: string | null;
    tracks?: Array<{ number: string; title: string; length?: number | null }>;
  }>;
}

export function toRecordDetails(_release: MusicBrainzReleaseDetails): RecordDetails {
  return { songs: [] };
}
