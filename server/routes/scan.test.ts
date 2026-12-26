import express from 'express';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';

// db.ts reads CACHE_DB_PATH at module load time, so it must be set before
// the module (and anything that transitively imports it) is loaded.
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-scan-test-'));
process.env.CACHE_DB_PATH = path.join(scratchDir, 'cache.db');

const { initDb, db, getUserVisionCallCount } = await import('../db.js');
const { computeHash } = await import('../imageHash.js');
const { createAuthMiddleware } = await import('../auth.js');
const { refreshLiveConfig, resetLiveConfig } = await import('../liveConfig.js');
const { scanRouter } = await import('./scan.js');

initDb();

// Two fixed identities so tests can exercise cross-user isolation of the
// pHash matcher. The middleware itself is covered by auth.test.ts.
const USERS: Record<string, { uid: string; email: string; emailVerified?: boolean }> = {
  'token-a': { uid: 'user-a', email: 'a@example.com' },
  'token-b': { uid: 'user-b', email: 'b@example.com' },
  'token-admin': { uid: 'user-admin', email: 'owner@example.com', emailVerified: true },
  'token-impostor': { uid: 'user-impostor', email: 'owner@example.com', emailVerified: false },
};

const originalFetch = globalThis.fetch;

// A minimal valid 1x1 JPEG.
const TINY_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAf/AABEIAAQABAMBEQACEQEDEQH/xAGiAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgsQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+gEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoLEQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYnKCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/2gAMAwEAAhEDEQA/APxfr/Kc/wC/g//Z';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

/** One release-group search result plus the enrichment fetches searchGroups makes for it. */
function releaseGroupSearchMocks(url: string, groupId: string, title: string, artist: string): Response | undefined {
  const normalized = url.toLowerCase();
  if (normalized.includes('/ws/2/release-group?')) {
    return jsonResponse({
      count: 1,
      'release-groups': [
        {
          id: groupId,
          title,
          'first-release-date': '2000-06-06',
          'primary-type': 'Album',
          'artist-credit': [{ artist: { name: artist } }],
        },
      ],
    });
  }
  if (normalized.includes('/ws/2/release?') && normalized.includes('rgid')) {
    return jsonResponse({
      releases: [
        {
          id: `${groupId}-release-1`,
          title,
          date: '2000-06-06',
          media: [{ format: '12" Vinyl' }],
          'artist-credit': [{ artist: { name: artist } }],
        },
      ],
    });
  }
  if (normalized.includes(`/ws/2/release-group/${groupId}`)) {
    return jsonResponse({ relations: [] });
  }
  return undefined;
}

function successfulVisionMock(): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    artist: 'Queens of the Stone Age',
                    title: 'Rated R',
                    confidence: 0.9,
                  }),
                },
              ],
            },
          },
        ],
      });
    }
    const mbResponse = releaseGroupSearchMocks(url, 'group-1', 'Rated R', 'Queens of the Stone Age');
    if (mbResponse) return mbResponse;
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;
}

async function startTestServer(): Promise<{ server: http.Server; port: number }> {
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.use(
    '/api/scan',
    createAuthMiddleware(async (token) => {
      const user = USERS[token];
      if (!user) throw new Error('unknown token');
      return user;
    }),
    scanRouter,
  );

  return await new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('Expected an ephemeral TCP port');
      }
      resolve({ server, port: address.port });
    });
  });
}

async function closeServer(server: http.Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

async function postScan(
  port: number,
  base64Image: string,
  headers: Record<string, string> = {},
  token = 'token-a',
): Promise<{ statusCode: number; json: any }> {
  return await new Promise((resolve, reject) => {
    const payload = JSON.stringify({ base64Image });
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/scan',
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(payload),
          authorization: `Bearer ${token}`,
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          resolve({ statusCode: res.statusCode ?? 0, json: parseJson(data) });
        });
      },
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function requestJson(
  port: number,
  path: string,
  method: 'GET' | 'POST',
  token = 'token-a',
): Promise<{ statusCode: number; json: any }> {
  return await new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path, method, headers: { authorization: `Bearer ${token}` } },
      (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          resolve({ statusCode: res.statusCode ?? 0, json: parseJson(data) });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

/** Undefined for a non-JSON body (e.g. Express's 404 page), so a missing route fails an assertion instead of hanging. */
function parseJson(data: string): any {
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  // Tests search for the same things with different answers.
  db.exec('DELETE FROM musicbrainz_responses');
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.VISION_DAILY_LIMIT;
  resetLiveConfig();
  db.exec('DELETE FROM collection');
  db.exec('DELETE FROM user_vision_call_tracker');
});

test('POST /api/scan falls through to vision suggestions when no pHash match exists', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = successfulVisionMock();

  const { server, port } = await startTestServer();
  try {
    const res = await postScan(port, TINY_JPEG_BASE64);

    assert.equal(res.statusCode, 200);
    assert.equal(res.json.matched, false);
    assert.equal(Array.isArray(res.json.vision?.guesses), true);
    const guess = res.json.vision?.guesses[0];
    assert.equal(guess?.title, 'Rated R');
    assert.equal(guess?.validated, true, 'a guess that MusicBrainz finds a release group for must be marked validated');
    assert.equal(Array.isArray(guess?.matchedGroups), true);
    assert.equal(guess?.matchedGroups[0]?.releaseGroupId, 'group-1');
    assert.equal(guess?.matchedGroups[0]?.title, 'Rated R');
    assert.equal(res.json.vision?.suggestedQuery, 'Queens of the Stone Age Rated R');
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan omits suggestions when the vision call fails', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = (async () => jsonResponse({ error: 'boom' }, 500)) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    const res = await postScan(port, TINY_JPEG_BASE64);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json, { matched: false, aiUnavailable: true });
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan skips the vision call when the daily cap is already exceeded', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.VISION_DAILY_LIMIT = '2';
  db.prepare(
    'INSERT INTO user_vision_call_tracker (date, user_id, call_count) VALUES (?, ?, ?)',
  ).run(todayKey(), 'user-a', 2);

  let visionCalled = false;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com') || url.includes('openrouter.ai')) {
      visionCalled = true;
    }
    return jsonResponse({ error: 'should not be called' }, 500);
  }) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    const res = await postScan(port, TINY_JPEG_BASE64);

    assert.deepEqual(res.json, { matched: false, limitReached: true });
    assert.equal(visionCalled, false);
    assert.equal(getUserVisionCallCount(todayKey(), 'user-a'), 2, 'a blocked scan must not add to the count');
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan returns the local match immediately without calling vision', async () => {
  const fixtureBuffer = Buffer.from(TINY_JPEG_BASE64, 'base64');
  const hash = await computeHash(fixtureBuffer);
  db.prepare(
    `INSERT INTO collection (id, artist, title, date_added, phash, user_id) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run('existing-1', 'Existing Artist', 'Existing Album', Date.now(), hash, 'user-a');

  process.env.GEMINI_API_KEY = 'test-key';
  let visionCalled = false;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com') || url.includes('openrouter.ai')) {
      visionCalled = true;
    }
    return jsonResponse({ error: 'should not be called' }, 500);
  }) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    const res = await postScan(port, TINY_JPEG_BASE64);

    assert.equal(res.json.matched, true);
    assert.equal(res.json.record.artist, 'Existing Artist');
    assert.equal(visionCalled, false);
  } finally {
    await closeServer(server);
  }
});

test("POST /api/scan never matches another user's collection record", async () => {
  const fixtureBuffer = Buffer.from(TINY_JPEG_BASE64, 'base64');
  const hash = await computeHash(fixtureBuffer);
  db.prepare(
    `INSERT INTO collection (id, artist, title, date_added, phash, user_id) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run('a-owned-record', 'Private Artist', 'Private Album', Date.now(), hash, 'user-a');

  // No vision key configured: a non-match degrades to a plain { matched: false }.
  const { server, port } = await startTestServer();
  try {
    const res = await postScan(port, TINY_JPEG_BASE64, {}, 'token-b');

    assert.equal(res.statusCode, 200);
    assert.equal(
      res.json.matched,
      false,
      "user B's scan must not pHash-match a record that only exists in user A's collection",
    );
    assert.equal(res.json.record, undefined, "user A's record metadata must not leak to user B");
  } finally {
    await closeServer(server);
  }
});

function threeGuessVisionResponse(): Response {
  return jsonResponse({
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify([
                { artist: 'Queens of the Stone Age', title: 'Rated R', confidence: 1.0 },
                { artist: 'Queens of the Stone Age', title: 'Songs for the Deaf', confidence: 0.92 },
                { artist: 'Queens of the Stone Age', title: 'Lullabies to Paralyze', confidence: 0.6 },
              ]),
            },
          ],
        },
      },
    ],
  });
}

test('POST /api/scan validates each guess with a structured release-group search and flags them individually', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    const normalizedUrl = url.toLowerCase();
    if (url.includes('generativelanguage.googleapis.com')) {
      return threeGuessVisionResponse();
    }

    // Structured group search: only "Songs for the Deaf" finds anything.
    if (normalizedUrl.includes('/ws/2/release-group?')) {
      // The query must be the structured (indexed) form, with the artist and
      // title as separate fielded clauses — not a flat combined string.
      assert.equal(normalizedUrl.includes('artist'), true, 'validation query must contain a fielded artist clause');
      assert.equal(normalizedUrl.includes('releasegroup'), true, 'validation query must contain a fielded title clause');
      if (normalizedUrl.includes('songs') && normalizedUrl.includes('deaf')) {
        return jsonResponse({
          count: 1,
          'release-groups': [
            {
              id: 'group-sftd',
              title: 'Songs for the Deaf',
              'first-release-date': '2002-08-27',
              'primary-type': 'Album',
              'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
            },
          ],
        });
      }
      return jsonResponse({ count: 0, 'release-groups': [] });
    }
    const enrichment = releaseGroupSearchMocks(url, 'group-sftd', 'Songs for the Deaf', 'Queens of the Stone Age');
    if (enrichment) return enrichment;

    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    const res = await postScan(port, TINY_JPEG_BASE64);

    assert.equal(res.statusCode, 200);
    assert.equal(res.json.matched, false);
    assert.equal(Array.isArray(res.json.vision?.guesses), true);
    assert.equal(res.json.vision?.guesses.length, 3);

    const [ratedR, sftd, lullabies] = res.json.vision.guesses;
    assert.equal(ratedR.title, 'Rated R');
    assert.equal(ratedR.validated, false, 'a guess MusicBrainz has no release group for must not be validated');
    assert.deepEqual(ratedR.matchedGroups, []);

    assert.equal(sftd.title, 'Songs for the Deaf');
    assert.equal(sftd.validated, true);
    assert.equal(sftd.matchedGroups[0]?.releaseGroupId, 'group-sftd');

    assert.equal(lullabies.title, 'Lullabies to Paralyze');
    assert.equal(lullabies.validated, false);
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan reports notAlbumCover and runs zero validation searches when the AI declines a non-sleeve photo', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  let musicBrainzCalled = false;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ isAlbumCover: false, guesses: [] }) }],
            },
          },
        ],
      });
    }
    if (url.toLowerCase().includes('musicbrainz.org')) {
      musicBrainzCalled = true;
      return jsonResponse({ count: 0, 'release-groups': [] });
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    const res = await postScan(port, TINY_JPEG_BASE64);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json, { matched: false, notAlbumCover: true });
    assert.equal(musicBrainzCalled, false, 'a declined non-album photo must not trigger any validation search');
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan still counts a declined non-album photo against the daily vision quota', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ isAlbumCover: false, guesses: [] }) }] } }],
      });
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    await postScan(port, TINY_JPEG_BASE64);
    const quota = await requestJson(port, '/api/scan/quota', 'GET');
    assert.equal(quota.json.used, 1, 'the vision call still happened, so it should count against the quota');
  } finally {
    await closeServer(server);
  }
});

test('GET /api/scan/quota reports the default limit and 0 used when no scans have run today', async () => {
  const { server, port } = await startTestServer();
  try {
    const res = await requestJson(port, '/api/scan/quota', 'GET');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json, { used: 0, limit: 5, remaining: 5, canReset: false });
  } finally {
    await closeServer(server);
  }
});

test('GET /api/scan/quota respects VISION_DAILY_LIMIT and reflects prior vision-triggering scans', async () => {
  process.env.VISION_DAILY_LIMIT = '2';
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = successfulVisionMock();

  const { server, port } = await startTestServer();
  try {
    await postScan(port, TINY_JPEG_BASE64);

    const res = await requestJson(port, '/api/scan/quota', 'GET');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json, { used: 1, limit: 2, remaining: 1, canReset: false });
  } finally {
    await closeServer(server);
  }
});

test('GET /api/scan/quota never reports negative remaining once usage exceeds the limit', async () => {
  // Reachable when a limit is lowered after the scans were made.
  process.env.VISION_DAILY_LIMIT = '1';
  setUsed('user-a', 2);

  const { server, port } = await startTestServer();
  try {
    const res = await requestJson(port, '/api/scan/quota', 'GET');
    assert.equal(res.json.used, 2);
    assert.equal(res.json.remaining, 0);
  } finally {
    await closeServer(server);
  }
});

test("GET /api/scan/quota is scoped per user — one user's scans don't count against another's quota", async () => {
  process.env.VISION_DAILY_LIMIT = '5';
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = successfulVisionMock();

  const { server, port } = await startTestServer();
  try {
    await postScan(port, TINY_JPEG_BASE64, {}, 'token-a');
    await postScan(port, TINY_JPEG_BASE64, {}, 'token-a');

    const quotaA = await requestJson(port, '/api/scan/quota', 'GET', 'token-a');
    assert.equal(quotaA.json.used, 2);

    const quotaB = await requestJson(port, '/api/scan/quota', 'GET', 'token-b');
    assert.equal(quotaB.json.used, 0, "user-b's quota must not reflect user-a's scans");
    assert.equal(quotaB.json.remaining, 5);
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan leaves a guess unchecked when its search fails, without failing the scan', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    const normalizedUrl = url.toLowerCase();
    if (url.includes('generativelanguage.googleapis.com')) {
      return threeGuessVisionResponse();
    }

    if (normalizedUrl.includes('/ws/2/release-group?')) {
      // "Rated R" validation blows up server-side; the others behave.
      if (normalizedUrl.includes('rated')) {
        return jsonResponse({ error: 'boom' }, 500);
      }
      if (normalizedUrl.includes('songs') && normalizedUrl.includes('deaf')) {
        return jsonResponse({
          count: 1,
          'release-groups': [
            {
              id: 'group-sftd',
              title: 'Songs for the Deaf',
              'first-release-date': '2002-08-27',
              'primary-type': 'Album',
              'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
            },
          ],
        });
      }
      return jsonResponse({ count: 0, 'release-groups': [] });
    }
    const enrichment = releaseGroupSearchMocks(url, 'group-sftd', 'Songs for the Deaf', 'Queens of the Stone Age');
    if (enrichment) return enrichment;

    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    const res = await postScan(port, TINY_JPEG_BASE64);

    assert.equal(res.statusCode, 200);
    assert.equal(res.json.matched, false);
    assert.equal(res.json.vision?.guesses.length, 3);
    assert.equal(res.json.vision?.guesses[0]?.validated, undefined, 'a failed search says nothing about the guess');
    assert.equal(res.json.vision?.guesses[1]?.validated, true);
  } finally {
    await closeServer(server);
  }
});

/** Answers the AI with three guesses and MusicBrainz with whatever `search` returns, counting its requests. */
async function scanWith(search: (query: string) => Response) {
  process.env.GEMINI_API_KEY = 'test-key';
  const queries: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) return threeGuessVisionResponse();
    if (url.includes('coverartarchive.org')) return new Response(null, { status: 404 });
    const query = new URL(url).searchParams.get('query') ?? '';
    queries.push(query);
    return search(query);
  }) as typeof fetch;
  const { server, port } = await startTestServer();
  try {
    const res = await postScan(port, TINY_JPEG_BASE64);
    assert.equal(res.statusCode, 200);
    return { queries, guesses: res.json.vision.guesses };
  } finally {
    await closeServer(server);
  }
}

const ALIVE = {
  id: 'alive',
  title: 'Rated R (Deluxe)',
  'first-release-date': '2010-08-03',
  'primary-type': 'Album',
  'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
};

test('POST /api/scan offers similar albums, not a match, when no guess is on MusicBrainz', async () => {
  let calls = 0;
  const { queries, guesses } = await scanWith(() => {
    calls += 1;
    return jsonResponse(calls <= 3 ? { count: 0, 'release-groups': [] } : { count: 1, 'release-groups': [ALIVE] });
  });
  assert.equal(queries.length, 4, 'one search per guess, then one looser search');
  assert.deepEqual(guesses[0].similarGroups?.map((g: { releaseGroupId: string }) => g.releaseGroupId), ['alive']);
  assert.equal(guesses[0].validated, false);
  assert.deepEqual(guesses[0].matchedGroups, []);
  assert.equal(guesses[1].similarGroups, undefined);
});

test('POST /api/scan says when even the looser search finds nothing, so the app need not repeat it', async () => {
  const { guesses } = await scanWith(() => jsonResponse({ count: 0, 'release-groups': [] }));
  assert.deepEqual(guesses[0].similarGroups, []);
});

test('POST /api/scan runs no looser search once a guess is found', async () => {
  const { queries } = await scanWith((query) =>
    jsonResponse(/deaf/i.test(query) ? { count: 1, 'release-groups': [ALIVE] } : { count: 0, 'release-groups': [] }));
  assert.equal(queries.length, 3);
});

const setUsed = (uid: string, count: number) =>
  db.prepare('INSERT INTO user_vision_call_tracker (date, user_id, call_count) VALUES (?, ?, ?)').run(todayKey(), uid, count);

const makeOwnerAdmin = () =>
  refreshLiveConfig({
    load: async () => ({ scan_limits: JSON.stringify({ default: 2, adminLimit: 50, admins: ['owner@example.com'] }) }),
  });

test('POST /api/scan refunds the scan when no AI provider answers', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.OPENROUTER_API_KEY = 'test-key';
  globalThis.fetch = (async () => jsonResponse({ error: 'boom' }, 500)) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    await postScan(port, TINY_JPEG_BASE64);
    assert.equal(getUserVisionCallCount(todayKey(), 'user-a'), 0);
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan says when the AI is unreachable, and tells only admins why', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.OPENROUTER_API_KEY = 'test-key';
  globalThis.fetch = (async () => jsonResponse({ error: { status: 'NOT_FOUND' } }, 404)) as typeof fetch;
  await makeOwnerAdmin();

  const { server, port } = await startTestServer();
  try {
    const ordinary = await postScan(port, TINY_JPEG_BASE64);
    assert.deepEqual(ordinary.json, { matched: false, aiUnavailable: true });

    const admin = await postScan(port, TINY_JPEG_BASE64, {}, 'token-admin');
    assert.equal(admin.json.aiUnavailable, true);
    assert.deepEqual(admin.json.aiFailures.map((f: { reason: string }) => f.reason), ['HTTP 404 NOT_FOUND', 'HTTP 404 NOT_FOUND']);
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan counts a scan the AI answered', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = successfulVisionMock();

  const { server, port } = await startTestServer();
  try {
    await postScan(port, TINY_JPEG_BASE64);
    assert.equal(getUserVisionCallCount(todayKey(), 'user-a'), 1);
  } finally {
    await closeServer(server);
  }
});

test('GET /api/scan/quota uses the live per-user limit and says who can reset', async () => {
  await makeOwnerAdmin();
  setUsed('user-admin', 3);
  setUsed('user-a', 9);

  const { server, port } = await startTestServer();
  try {
    assert.deepEqual((await requestJson(port, '/api/scan/quota', 'GET', 'token-admin')).json, {
      used: 3, limit: 50, remaining: 47, canReset: true,
    });
    assert.deepEqual((await requestJson(port, '/api/scan/quota', 'GET')).json, {
      used: 9, limit: 2, remaining: 0, canReset: false,
    });
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan/quota/reset clears only the calling admin\'s usage for today', async () => {
  await makeOwnerAdmin();
  setUsed('user-admin', 50);
  setUsed('user-a', 2);

  const { server, port } = await startTestServer();
  try {
    const res = await requestJson(port, '/api/scan/quota/reset', 'POST', 'token-admin');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json, { used: 0, limit: 50, remaining: 50, canReset: true });
    assert.equal(getUserVisionCallCount(todayKey(), 'user-a'), 2);
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan/quota/reset refuses non-admins and unverified admin emails', async () => {
  await makeOwnerAdmin();
  setUsed('user-a', 2);
  setUsed('user-impostor', 2);

  const { server, port } = await startTestServer();
  try {
    assert.equal((await requestJson(port, '/api/scan/quota/reset', 'POST')).statusCode, 403);
    assert.equal((await requestJson(port, '/api/scan/quota/reset', 'POST', 'token-impostor')).statusCode, 403);
    assert.equal(getUserVisionCallCount(todayKey(), 'user-a'), 2);
    assert.equal(getUserVisionCallCount(todayKey(), 'user-impostor'), 2);
  } finally {
    await closeServer(server);
  }
});

/** Scans the way the app does, handing over each event as it arrives. */
async function streamScan(port: number, onEvent: (event: any) => void = () => {}, base64Image = TINY_JPEG_BASE64, token = 'token-a') {
  const res = await originalFetch(`http://127.0.0.1:${port}/api/scan`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'text/event-stream, application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ base64Image }),
  });
  const events: any[] = [];
  let text = '';
  const decoder = new TextDecoder();
  const reader = res.body!.getReader();
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    text += decoder.decode(read.value, { stream: true });
    const parts = text.split('\n\n');
    text = parts.pop()!;
    for (const part of parts) {
      const event = JSON.parse(part.replace(/^data: /, ''));
      events.push(event);
      onEvent(event);
    }
  }
  return { res, events };
}

test('POST /api/scan says the AI is being asked before the AI has answered', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const answer = successfulVisionMock();
  let letAiAnswer = () => {};
  let heardBeforeAnswer = false;
  const heard = new Promise<void>((resolve) => { letAiAnswer = resolve; });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (urlOf(input).includes('generativelanguage')) {
      const timeout = new Promise<void>((resolve) => setTimeout(resolve, 1500).unref());
      await Promise.race([heard.then(() => { heardBeforeAnswer = true; }), timeout]);
    }
    return answer(input, init);
  }) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    const { res, events } = await streamScan(port, (event) => event.progress?.step === 'ai' && letAiAnswer());
    assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);
    assert.equal(res.headers.get('x-accel-buffering'), 'no', 'nginx would otherwise hold every step back until the end');
    assert.equal(heardBeforeAnswer, true);
    assert.deepEqual(events.slice(0, -1).map((event) => event.progress), [
      { step: 'ai' },
      { step: 'musicbrainz', bestGuess: 'Rated R', checked: 0, total: 1, compared: 0 },
      { step: 'musicbrainz', bestGuess: 'Rated R', checked: 1, total: 1, compared: 0 },
    ]);
    assert.equal(events.at(-1).result.vision.guesses[0].validated, true);
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan counts each guess looked up, then says it is looking for similar albums', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    urlOf(input).includes('generativelanguage')
      ? threeGuessVisionResponse()
      : jsonResponse({ count: 0, 'release-groups': [] })) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    const { events } = await streamScan(port);
    const searches = events.flatMap(({ progress }) => (progress?.step === 'musicbrainz' ? [progress] : []));
    assert.deepEqual(searches.map(({ checked, total }) => `${checked}/${total}`), ['0/3', '1/3', '2/3', '3/3', '3/3']);
    assert.deepEqual(searches.map(({ loosening }) => Boolean(loosening)), [false, false, false, false, true]);
  } finally {
    await closeServer(server);
  }
});

const THE_GAME = '75702ddf-a46c-3cac-bace-0a466eb3c37c';
const PABLO_HONEY = 'cd76f76b-ff15-3784-a71d-4da3078a6851';
const art = (id: string) => fs.readFileSync(new URL(`../../public/demo-data/art/${id}.jpg`, import.meta.url));

test('POST /api/scan says which guess led to an album with the cover in the photo', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const groupsOf = (ids: string[]) =>
    jsonResponse({ count: ids.length, 'release-groups': ids.map((id) => ({ ...ALIVE, id })) });
  const coverless = Array.from({ length: 4 }, (_, i) => `00000000-0000-4000-8000-00000000000${i}`);
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage')) return threeGuessVisionResponse();
    if (url.includes('coverartarchive.org')) {
      const id = [THE_GAME, PABLO_HONEY].find((known) => url.includes(known));
      return id ? new Response(new Uint8Array(art(id))) : new Response(null, { status: 404 });
    }
    // The AI is surest of the wrong album, and the right one isn't at the top of its search either.
    return groupsOf(/deaf/i.test(url) ? [...coverless, THE_GAME] : /rated/i.test(url) ? [PABLO_HONEY] : []);
  }) as typeof fetch;

  const { server, port } = await startTestServer();
  try {
    const { events } = await streamScan(port, undefined, art(THE_GAME).toString('base64'));
    const [ratedR, sftd] = events.at(-1).result.vision.guesses;
    assert.deepEqual(sftd.coverMatchIds, [THE_GAME]);
    assert.deepEqual(ratedR.coverMatchIds, []);
    assert.equal(events.at(-2).progress.compared, 2);
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan tells only admins that the first AI failed, and why', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.OPENROUTER_API_KEY = 'test-key';
  globalThis.fetch = (async () => jsonResponse({ error: { status: 'UNAVAILABLE' } }, 503)) as typeof fetch;
  await makeOwnerAdmin();

  const { server, port } = await startTestServer();
  try {
    const ordinary = await streamScan(port);
    assert.deepEqual(ordinary.events, [{ progress: { step: 'ai' } }, { result: { matched: false, aiUnavailable: true } }]);

    const admin = await streamScan(port, undefined, undefined, 'token-admin');
    assert.equal(admin.events.length, 3);
    const { step, failed } = admin.events[1].progress;
    assert.equal(step, 'ai');
    assert.equal(failed?.provider, 'Gemini');
    assert.equal(failed?.reason, 'HTTP 503 UNAVAILABLE');
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan never claims to ask the AI once the daily limit is reached', async () => {
  process.env.VISION_DAILY_LIMIT = '1';
  setUsed('user-a', 1);
  const { server, port } = await startTestServer();
  try {
    assert.deepEqual((await streamScan(port)).events, [{ result: { matched: false, limitReached: true } }]);
  } finally {
    await closeServer(server);
  }
});

test('POST /api/scan goes straight to the AI when the user says the owned album is wrong', async () => {
  const hash = await computeHash(Buffer.from(TINY_JPEG_BASE64, 'base64'));
  db.prepare('INSERT INTO collection (id, artist, title, date_added, phash, user_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run('wrong-match', 'Wrong', 'Wrong', 1, hash, 'user-a');
  process.env.GEMINI_API_KEY = 'test-key';
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    (urlOf(input).startsWith('http://127.0.0.1') ? originalFetch : successfulVisionMock())(input, init)) as typeof fetch;
  const { server, port } = await startTestServer();
  try {
    const scan = async (body: object) => {
      const res = await fetch(`http://127.0.0.1:${port}/api/scan`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer token-a' },
        body: JSON.stringify({ base64Image: TINY_JPEG_BASE64, ...body }),
      });
      return res.json();
    };
    assert.equal((await scan({})).matched, true);
    const second = await scan({ skipOwnedCheck: true });
    assert.equal(second.matched, false);
    assert.equal(second.vision?.guesses[0].title, 'Rated R');
  } finally {
    await closeServer(server);
  }
});
