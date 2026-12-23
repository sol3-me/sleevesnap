import type { Song } from '../types';

export interface SongSide {
  heading: string;
  songs: Song[];
}

/** Splits songs into the sides of a record, or the discs of anything else. */
export function toSides(songs: Song[]): SongSide[] {
  const sideOf = ({ number }: Song) => /^[A-Z]/i.exec(number)?.[0].toUpperCase();
  const hasDiscs = songs.some(({ disc }) => disc !== songs[0].disc);
  // Most sets carry on with C and D on the second disc. Some start again at A.
  const discsBySide = new Map<string, Set<number>>();
  for (const song of songs) {
    const side = sideOf(song);
    if (side) discsBySide.set(side, (discsBySide.get(side) ?? new Set()).add(song.disc));
  }
  const startsAgain = [...discsBySide.values()].some(({ size }) => size > 1);

  const headingOf = (song: Song) => {
    const side = sideOf(song);
    if (!side) return hasDiscs ? `Disc ${song.disc}` : '';
    return startsAgain ? `Disc ${song.disc}, side ${side}` : `Side ${side}`;
  };
  const sides: SongSide[] = [];
  for (const song of songs) {
    const heading = headingOf(song);
    const last = sides.at(-1);
    if (last?.heading === heading) last.songs.push(song);
    else sides.push({ heading, songs: [song] });
  }
  return sides;
}

export function songLength(seconds: number | undefined): string {
  if (!seconds) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  const [hours, minutes, rest] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}
