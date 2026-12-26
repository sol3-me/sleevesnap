import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DB_PATH = process.env.CACHE_DB_PATH ?? path.join(process.cwd(), 'data', 'cache.db');

// Ensure parent directory exists
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

/**
 * Create all required tables if they do not already exist.
 * Migration-safe: uses IF NOT EXISTS everywhere.
 */
export function initDb(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS collection (
      id          TEXT PRIMARY KEY,
      artist      TEXT NOT NULL,
      title       TEXT NOT NULL,
      year        TEXT,
      release_date TEXT,
      genre       TEXT,
      format      TEXT,
      country     TEXT,
      release_status TEXT,
      edition     TEXT,
      musicbrainz_id TEXT,
      release_group_id TEXT,
      release_group_title TEXT,
      release_group_url TEXT,
      release_url TEXT,
      discogs_url TEXT,
      thumbnail_url TEXT,
      cover_url   TEXT,
      date_added  INTEGER NOT NULL,
      notes       TEXT
    );

    CREATE TABLE IF NOT EXISTS cover_cache (
      cache_key   TEXT PRIMARY KEY,
      cover_url   TEXT NOT NULL,
      fetched_at  INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_vision_call_tracker (
      date        TEXT NOT NULL,
      user_id     TEXT NOT NULL,
      call_count  INTEGER NOT NULL,
      PRIMARY KEY (date, user_id)
    );

    CREATE TABLE IF NOT EXISTS release_group_cache (
      release_group_id   TEXT PRIMARY KEY,
      available_formats  TEXT NOT NULL,
      raw_releases       TEXT NOT NULL,
      discogs_master_url TEXT,
      discogs_checked    INTEGER NOT NULL DEFAULT 0,
      fetched_at         INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id          TEXT PRIMARY KEY,
      card_size        TEXT NOT NULL DEFAULT 'M',
      preferred_format TEXT,
      preferred_region TEXT
    );

    CREATE TABLE IF NOT EXISTS record_details (
      mbid        TEXT PRIMARY KEY,
      details     TEXT NOT NULL,
      fetched_at  INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS album_genres (
      release_group_id TEXT PRIMARY KEY,
      genres           TEXT NOT NULL,
      fetched_at       INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS musicbrainz_responses (
      url         TEXT PRIMARY KEY,
      body        BLOB NOT NULL, -- gzipped JSON
      fetched_at  INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS musicbrainz_responses_by_age ON musicbrainz_responses (fetched_at);

    CREATE TABLE IF NOT EXISTS album_artists (
      release_group_id  TEXT PRIMARY KEY,
      artist_id         TEXT, -- NULL when it's by various artists, or MusicBrainz no longer has it
      artist_name       TEXT,
      fetched_at        INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS artist_studio_albums (
      artist_id   TEXT PRIMARY KEY,
      albums      TEXT NOT NULL,
      fetched_at  INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS artist_best_albums (
      artist_id   TEXT PRIMARY KEY,
      albums      TEXT NOT NULL,
      fetched_at  INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cover_swatches (
      picture    TEXT PRIMARY KEY, -- where it came from: a photo's storage key or a Cover Art Archive path
      swatch     BLOB,             -- NULL when there is no such picture
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scan_history (
      id                  TEXT PRIMARY KEY,
      created_at          INTEGER NOT NULL,
      image_url           TEXT,
      vision_guesses      TEXT,
      suggested_query     TEXT,
      initial_suggestions TEXT,
      searches            TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS capture_items (
      id                TEXT PRIMARY KEY,
      user_id           TEXT NOT NULL,
      user_email        TEXT,
      photo_id          TEXT NOT NULL,
      photo_url         TEXT NOT NULL,
      created_at        INTEGER NOT NULL,
      updated_at        INTEGER NOT NULL,
      status            TEXT NOT NULL,
      guesses           TEXT NOT NULL DEFAULT '[]',
      matched_groups    TEXT NOT NULL DEFAULT '[]',
      chosen_group      TEXT,
      possible_owned_id TEXT,
      phash             TEXT,
      attempts          INTEGER NOT NULL DEFAULT 0,
      error             TEXT
    );

    CREATE INDEX IF NOT EXISTS capture_items_by_user ON capture_items (user_id, created_at);
  `);

  // Incremental migration: add phash column if it doesn't exist yet
  const cols = db.pragma('table_info(collection)') as Array<{ name: string }>;
  const addColumnIfMissing = (columnName: string, columnType: string) => {
    if (!cols.some((c) => c.name === columnName)) {
      db.exec(`ALTER TABLE collection ADD COLUMN ${columnName} ${columnType}`);
      console.log(`[db] Added ${columnName} column to collection`);
    }
  };

  addColumnIfMissing('phash', 'TEXT');
  addColumnIfMissing('user_id', 'TEXT');

  const scanHistoryCols = db.pragma('table_info(scan_history)') as Array<{ name: string }>;
  if (!scanHistoryCols.some((c) => c.name === 'user_id')) {
    db.exec('ALTER TABLE scan_history ADD COLUMN user_id TEXT');
    console.log('[db] Added user_id column to scan_history');
  }
  addColumnIfMissing('release_date', 'TEXT');
  addColumnIfMissing('format', 'TEXT');
  addColumnIfMissing('country', 'TEXT');
  addColumnIfMissing('release_status', 'TEXT');
  addColumnIfMissing('edition', 'TEXT');
  addColumnIfMissing('musicbrainz_id', 'TEXT');
  addColumnIfMissing('release_group_id', 'TEXT');
  addColumnIfMissing('release_group_title', 'TEXT');
  addColumnIfMissing('release_group_url', 'TEXT');
  addColumnIfMissing('release_url', 'TEXT');
  addColumnIfMissing('discogs_url', 'TEXT');
  addColumnIfMissing('thumbnail_url', 'TEXT');
  addColumnIfMissing('cover_source', 'TEXT');
  addColumnIfMissing('album_year', 'TEXT');
  addColumnIfMissing('vinyl', 'TEXT');
  addColumnIfMissing('match_history', 'TEXT');
  fillAlbumYears();

  // One-time backfill for rows that predate cover_source: infer from
  // cover_url shape (a locally-stored photo means the scan-capture flow
  // already made it a "user" cover; everything else is MusicBrainz-sourced).
  // Scoped to IS NULL so it never overwrites a value a user later set via
  // the cover-picker toggle.
  db.exec(
    "UPDATE collection SET cover_source = CASE WHEN cover_url LIKE '%/covers/%' THEN 'user' ELSE 'musicbrainz' END WHERE cover_source IS NULL",
  );

  // Web-optimized thumbnail URL for landing-pool covers (full-res cover_url
  // stays for the in-app collection view).
  const coverCacheCols = db.pragma('table_info(cover_cache)') as Array<{ name: string }>;
  if (!coverCacheCols.some((c) => c.name === 'thumb_url')) {
    db.exec('ALTER TABLE cover_cache ADD COLUMN thumb_url TEXT');
    console.log('[db] Added thumb_url column to cover_cache');
  }

  const userSettingsCols = db.pragma('table_info(user_settings)') as Array<{ name: string }>;
  const addUserSettingsColumnIfMissing = (columnName: string, columnType: string) => {
    if (!userSettingsCols.some((c) => c.name === columnName)) {
      db.exec(`ALTER TABLE user_settings ADD COLUMN ${columnName} ${columnType}`);
      console.log(`[db] Added ${columnName} column to user_settings`);
    }
  };
  addUserSettingsColumnIfMissing('preferred_format', 'TEXT');
  addUserSettingsColumnIfMissing('preferred_region', 'TEXT');
  addUserSettingsColumnIfMissing('shelf', 'TEXT');

  console.log('[db] Database initialised at', DB_PATH);
}

/**
 * Works out when each album first came out from the editions already looked up
 * on MusicBrainz: `year` is the owned edition's, which for a reissue is decades
 * later. Albums saved without an edition already have the right `year`.
 */
export function fillAlbumYears(): void {
  db.exec(`
    UPDATE collection SET album_year = (
      SELECT MIN(substr(json_extract(release.value, '$.date'), 1, 4))
      FROM release_group_cache AS cached, json_each(cached.raw_releases) AS release
      WHERE cached.release_group_id = collection.release_group_id
        AND json_extract(release.value, '$.date') <> ''
    )
    WHERE album_year IS NULL AND release_group_id IS NOT NULL
  `);
}

/**
 * Atomically increments and returns a user's vision-call counter for `date`
 * (YYYY-MM-DD). Used to enforce each user's daily cap on AI vision calls.
 *
 * Synchronous and called before any `await` in the caller, so there's no
 * race window across concurrent requests: better-sqlite3 is synchronous and
 * Node is single-threaded, so this statement always completes atomically
 * before another request's handler can run.
 */
export function incrementUserVisionCallCount(date: string, userId: string): number {
  const row = db
    .prepare(
      `INSERT INTO user_vision_call_tracker (date, user_id, call_count) VALUES (?, ?, 1)
       ON CONFLICT(date, user_id) DO UPDATE SET call_count = call_count + 1
       RETURNING call_count`,
    )
    .get(date, userId) as { call_count: number };
  return row.call_count;
}

/**
 * Reads a user's vision-call counter for `date` (YYYY-MM-DD) without
 * incrementing it — used to show the user their remaining daily scan
 * allowance. Returns 0 for a user/date with no recorded calls.
 */
export function getUserVisionCallCount(date: string, userId: string): number {
  const row = db
    .prepare('SELECT call_count FROM user_vision_call_tracker WHERE date = ? AND user_id = ?')
    .get(date, userId) as { call_count: number } | undefined;
  return row?.call_count ?? 0;
}

/**
 * Deletes a user's `scan_history` rows except their `keep` most recent,
 * returning the `id` of each pruned row so the caller can also remove its
 * stored blob (blob storage keys are derived from the id, not stored
 * separately). Per-user, so one user's scanning never evicts another's
 * history. Keeps scan history's DB + storage footprint bounded without any
 * separate maintenance job.
 */
export function pruneScanHistory(keep: number, userId: string): string[] {
  const rows = db
    .prepare(
      `DELETE FROM scan_history
       WHERE user_id = ?
         AND id NOT IN (
           SELECT id FROM scan_history WHERE user_id = ?
           ORDER BY created_at DESC, rowid DESC LIMIT ?
         )
       RETURNING id`,
    )
    .all(userId, userId, keep) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

/** Gives back one vision call that never got an answer. Never goes below zero, even after a reset. */
export function refundUserVisionCall(date: string, userId: string): void {
  db.prepare(
    'UPDATE user_vision_call_tracker SET call_count = MAX(0, call_count - 1) WHERE date = ? AND user_id = ?',
  ).run(date, userId);
}

/** Clears a user's vision-call counter for `date`. */
export function resetUserVisionCalls(date: string, userId: string): void {
  db.prepare('DELETE FROM user_vision_call_tracker WHERE date = ? AND user_id = ?').run(date, userId);
}
