import type { AuthenticatedUser } from '../../auth.js';
import { db } from '../../db.js';
import type { VisionScanResult } from '../visionProvider/index.js';
import type { CaptureGroup } from './matchAlbum.js';

export type CaptureStatus =
  | 'queued'
  | 'waiting_for_scans'
  | 'identified'
  | 'ready'
  | 'needs_choice'
  | 'possibly_owned'
  | 'unrecognised'
  | 'failed';

/** One album found in one photo. See docs/superpowers/specs/2026-12-22-bulk-capture-design.md. */
export interface CaptureItem {
  id: string;
  userId: string;
  /** Verified email only, so the owner's own scan limit still applies after a restart. */
  userEmail: string | null;
  photoId: string;
  photoUrl: string;
  createdAt: number;
  updatedAt: number;
  status: CaptureStatus;
  guesses: VisionScanResult[];
  matchedGroups: CaptureGroup[];
  chosenGroup: CaptureGroup | null;
  possibleOwnedId: string | null;
  phash: string | null;
  attempts: number;
  error: string | null;
}

interface CaptureRow {
  id: string;
  user_id: string;
  user_email: string | null;
  photo_id: string;
  photo_url: string;
  created_at: number;
  updated_at: number;
  status: CaptureStatus;
  guesses: string;
  matched_groups: string;
  chosen_group: string | null;
  possible_owned_id: string | null;
  phash: string | null;
  attempts: number;
  error: string | null;
}

export type NewCapture = Pick<CaptureItem, 'id' | 'photoId' | 'photoUrl' | 'phash' | 'possibleOwnedId' | 'status'>;

type CaptureChanges = Partial<
  Pick<CaptureItem, 'status' | 'guesses' | 'matchedGroups' | 'chosenGroup' | 'possibleOwnedId' | 'attempts' | 'error'>
>;

export const photoKey = (photoId: string) => `captures/${photoId}.jpg`;

function toItem(row: CaptureRow): CaptureItem {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    photoId: row.photo_id,
    photoUrl: row.photo_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    status: row.status,
    guesses: JSON.parse(row.guesses) as VisionScanResult[],
    matchedGroups: JSON.parse(row.matched_groups) as CaptureGroup[],
    chosenGroup: row.chosen_group ? (JSON.parse(row.chosen_group) as CaptureGroup) : null,
    possibleOwnedId: row.possible_owned_id,
    phash: row.phash,
    attempts: row.attempts,
    error: row.error,
  };
}

/** Saves a new capture. Returns false when that id already exists. */
export function insertCapture(user: AuthenticatedUser, capture: NewCapture, now = Date.now()): boolean {
  const { changes } = db
    .prepare(
      `INSERT OR IGNORE INTO capture_items
         (id, user_id, user_email, photo_id, photo_url, created_at, updated_at, status, possible_owned_id, phash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      capture.id,
      user.uid,
      user.emailVerified && user.email ? user.email : null,
      capture.photoId,
      capture.photoUrl,
      now,
      now,
      capture.status,
      capture.possibleOwnedId,
      capture.phash,
    );
  return changes === 1;
}

export function listCaptures(userId: string): CaptureItem[] {
  const rows = db
    .prepare('SELECT * FROM capture_items WHERE user_id = ? ORDER BY created_at, rowid')
    .all(userId) as CaptureRow[];
  return rows.map(toItem);
}

export function getCapture(userId: string, id: string): CaptureItem | undefined {
  const row = db.prepare('SELECT * FROM capture_items WHERE id = ? AND user_id = ?').get(id, userId) as
    | CaptureRow
    | undefined;
  return row && toItem(row);
}

export function captureIdTaken(id: string): boolean {
  return db.prepare('SELECT 1 FROM capture_items WHERE id = ?').get(id) !== undefined;
}

export function countCaptures(userId: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM capture_items WHERE user_id = ?').get(userId) as { n: number }).n;
}

export function deleteCapture(userId: string, id: string): void {
  db.prepare('DELETE FROM capture_items WHERE id = ? AND user_id = ?').run(id, userId);
}

/**
 * Applies changes only while the item is still in the status the caller last
 * saw, so background work can't overwrite a person's choice or revive a
 * discarded item. Returns whether it applied.
 */
export function updateCapture(item: CaptureItem, changes: CaptureChanges, now = Date.now()): boolean {
  const next = { ...item, ...changes };
  const result = db
    .prepare(
      `UPDATE capture_items
       SET status = ?, guesses = ?, matched_groups = ?, chosen_group = ?, possible_owned_id = ?,
           attempts = ?, error = ?, updated_at = ?
       WHERE id = ? AND user_id = ? AND status = ?`,
    )
    .run(
      next.status,
      JSON.stringify(next.guesses),
      JSON.stringify(next.matchedGroups),
      next.chosenGroup ? JSON.stringify(next.chosenGroup) : null,
      next.possibleOwnedId,
      next.attempts,
      next.error,
      now,
      item.id,
      item.userId,
      item.status,
    );
  return result.changes === 1;
}

/** Everyone with unfinished work, with the email their limit depends on. */
export function usersWithWork(): AuthenticatedUser[] {
  const rows = db
    .prepare(
      `SELECT user_id, MAX(user_email) AS email FROM capture_items
       WHERE status IN ('queued', 'waiting_for_scans', 'identified')
       GROUP BY user_id ORDER BY MIN(created_at)`,
    )
    .all() as Array<{ user_id: string; email: string | null }>;
  return rows.map((row) => ({ uid: row.user_id, email: row.email ?? undefined, emailVerified: row.email !== null }));
}

/** Pauses or resumes a user's photos that still need an AI scan. */
export function setWaitingForScans(userId: string, waiting: boolean): void {
  const [from, to] = waiting ? ['queued', 'waiting_for_scans'] : ['waiting_for_scans', 'queued'];
  db.prepare('UPDATE capture_items SET status = ? WHERE user_id = ? AND status = ?').run(to, userId, from);
}

/** The user's oldest unfinished item that isn't waiting out a failed attempt. */
export function nextCapture(userId: string, now: number, retryDelayMs: number): CaptureItem | undefined {
  const row = db
    .prepare(
      `SELECT * FROM capture_items
       WHERE user_id = ? AND status IN ('queued', 'identified')
         AND (attempts = 0 OR updated_at + attempts * ? <= ?)
       ORDER BY created_at, rowid LIMIT 1`,
    )
    .get(userId, retryDelayMs, now) as CaptureRow | undefined;
  return row && toItem(row);
}
