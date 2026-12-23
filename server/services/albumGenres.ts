import { db } from '../db.js';
import { logWarn, newRequestId } from '../logger.js';

export interface AlbumGenreFiller {
  /** Starts looking up missing genres in the background, if it isn't already. */
  kick(): void;
  /** Works until nothing is missing, or a lookup fails. */
  drain(): Promise<void>;
}

interface AlbumGenreFillerDeps {
  /** Strongest first. Throws if the lookup should be tried again later. */
  fetchGenres: (releaseGroupId: string) => Promise<string[]>;
  /** Leaves turns at MusicBrainz for people who are searching. */
  pauseMs?: number;
}

function nextWithoutGenres(): string | undefined {
  const row = db
    .prepare(
      `SELECT release_group_id AS id FROM collection
       WHERE release_group_id IS NOT NULL
         AND release_group_id NOT IN (SELECT release_group_id FROM album_genres)
       ORDER BY date_added DESC LIMIT 1`,
    )
    .get() as { id: string } | undefined;
  return row?.id;
}

/** Looks up each owned album's genres on MusicBrainz, one at a time, and remembers them for good. */
export function createAlbumGenreFiller({ fetchGenres, pauseMs = 2000 }: AlbumGenreFillerDeps): AlbumGenreFiller {
  let running: Promise<void> | null = null;

  async function work(): Promise<void> {
    for (let id = nextWithoutGenres(); id; id = nextWithoutGenres()) {
      try {
        const genres = await fetchGenres(id);
        db.prepare('INSERT OR REPLACE INTO album_genres (release_group_id, genres, fetched_at) VALUES (?, ?, ?)').run(
          id,
          JSON.stringify(genres),
          Date.now(),
        );
      } catch (err) {
        // MusicBrainz is probably busy, so the rest can wait until the next kick.
        logWarn('genres', newRequestId(), 'Lookup failed, stopping for now', { error: String(err) });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
  }

  function drain(): Promise<void> {
    running ??= work().finally(() => {
      running = null;
    });
    return running;
  }

  return { kick: () => void drain(), drain };
}
