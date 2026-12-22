import { db } from './db.js';
import { hammingDistance } from './imageHash.js';

/** Differing bits allowed between two photos of the same sleeve; tuned for real-world variation. */
export const PHOTO_MATCH_THRESHOLD = 15;

/**
 * The user's own record whose stored photo looks most like this one. Only ever
 * compares within one user's collection, so nobody else's records can leak.
 */
export function closestOwnedPhoto<Row extends { phash: string | null }>(
  userId: string,
  hash: string,
): { row: Row | null; distance: number; compared: number } {
  const rows = db.prepare('SELECT * FROM collection WHERE user_id = ? AND phash IS NOT NULL').all(userId) as Row[];
  let row: Row | null = null;
  let distance = Infinity;
  for (const candidate of rows) {
    if (!candidate.phash) continue;
    const candidateDistance = hammingDistance(hash, candidate.phash);
    if (candidateDistance < distance) {
      distance = candidateDistance;
      row = candidate;
    }
  }
  return { row, distance, compared: rows.length };
}
