import { gunzipSync, gzipSync } from 'node:zlib';
import { db } from '../../db.js';

export interface ResponseCache {
  /** The kept answer if it's recent enough, otherwise a new one. An old one is used if asking fails. */
  load<T>(url: string, keepMs: number, fetchIt: () => Promise<T>): Promise<T>;
}

/** A hundred albums take up about 5 KB once gzipped, so this is tens of megabytes at most. */
const MAX_RESPONSES = 5_000;

/**
 * Keeps answers from MusicBrainz for everyone who uses this server. It only
 * allows about one request a second from us, however many people are searching.
 */
export function createResponseCache({ maxResponses = MAX_RESPONSES, now = Date.now }: { maxResponses?: number; now?: () => number } = {}): ResponseCache {
  const underway = new Map<string, Promise<unknown>>();

  const read = (url: string) =>
    db.prepare('SELECT body, fetched_at AS fetchedAt FROM musicbrainz_responses WHERE url = ?').get(url) as
      | { body: Buffer; fetchedAt: number }
      | undefined;

  function write(url: string, answer: unknown): void {
    db.prepare('INSERT OR REPLACE INTO musicbrainz_responses (url, body, fetched_at) VALUES (?, ?, ?)').run(url, gzipSync(JSON.stringify(answer)), now());
    db.prepare(
      `DELETE FROM musicbrainz_responses WHERE url IN
       (SELECT url FROM musicbrainz_responses ORDER BY fetched_at DESC LIMIT -1 OFFSET ?)`,
    ).run(maxResponses);
  }

  async function load<T>(url: string, keepMs: number, fetchIt: () => Promise<T>): Promise<T> {
    const kept = read(url);
    const keptAnswer = () => JSON.parse(gunzipSync(kept!.body).toString()) as T;
    if (kept && now() - kept.fetchedAt < keepMs) return keptAnswer();

    let request = underway.get(url) as Promise<T> | undefined;
    if (!request) {
      request = fetchIt()
        .then((answer) => {
          write(url, answer);
          return answer;
        })
        .finally(() => underway.delete(url));
      underway.set(url, request);
    }
    try {
      return await request;
    } catch (err) {
      if (!kept) throw err;
      console.warn(`[search] MusicBrainz failed, so using its answer from ${new Date(kept.fetchedAt).toISOString()}: ${url} — ${String(err)}`);
      return keptAnswer();
    }
  }

  return { load };
}
