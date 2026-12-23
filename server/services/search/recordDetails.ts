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

export function toRecordDetails(release: MusicBrainzReleaseDetails): RecordDetails {
  const [labelInfo] = release['label-info'] ?? [];
  return {
    songs: (release.media ?? []).flatMap(({ position, tracks = [] }, index) =>
      tracks.map(({ number, title, length }) => ({
        number,
        disc: position ?? index + 1,
        title,
        seconds: length ? Math.round(length / 1000) : undefined,
      })),
    ),
    label: labelInfo?.label?.name || undefined,
    catalogNumber: labelInfo?.['catalog-number'] || undefined,
    barcode: release.barcode || undefined,
  };
}
