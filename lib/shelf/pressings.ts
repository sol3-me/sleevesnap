import type { VinylRecord } from '../../types';
import type { Album } from '../albums';

/** One place on the shelf for every pressing owned. Each has its own artwork and vinyl. */
export function toPressings(albums: Album[]): Album[] {
  const pressed = ({ year }: VinylRecord) => year ?? '9999';
  return albums.flatMap((album) =>
    [...album.records]
      .sort((a, b) => pressed(a).localeCompare(pressed(b)) || a.dateAdded - b.dateAdded)
      .map((record) => ({ ...album, id: record.id, dateAdded: record.dateAdded, cover: record, records: [record] })),
  );
}

/** For example "2016 · DE · 12\" Vinyl · 180 gram". */
export function pressingDetails({ year, albumYear, country, format, edition }: VinylRecord): string {
  return [year ?? albumYear, country, format, edition].filter(Boolean).join(' · ');
}
