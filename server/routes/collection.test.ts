import express from 'express';
import { Jimp } from 'jimp';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

// db.ts and collection.ts (via storage/index.js) read these at module load
// time, so both must be set before those modules are imported.
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-collection-test-'));
process.env.CACHE_DB_PATH = path.join(scratchDir, 'cache.db');
process.env.STORAGE_LOCAL_PATH = path.join(scratchDir, 'covers');

const { db, initDb } = await import('../db.js');
const { createAuthMiddleware } = await import('../auth.js');
const { collectionRouter } = await import('./collection.js');

initDb();

// Two fixed identities so tests can exercise cross-user isolation. The
// middleware itself is covered by auth.test.ts; here it only exists to
// stamp req.user the way production will.
const USERS: Record<string, { uid: string; email: string }> = {
  'token-a': { uid: 'user-a', email: 'a@example.com' },
  'token-b': { uid: 'user-b', email: 'b@example.com' },
};

async function startTestServer(): Promise<{ server: http.Server; port: number }> {
  const app = express();
  app.use(express.json());
  app.use(
    '/api/collection',
    createAuthMiddleware(async (token) => {
      const user = USERS[token];
      if (!user) throw new Error('unknown token');
      return user;
    }),
    collectionRouter,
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
    server.close((err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

async function requestJson(
  port: number,
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  token: string | undefined,
  body?: unknown,
): Promise<{ statusCode: number; json: any }> {
  return await new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : undefined;
    const headers: Record<string, string | number> = {};
    if (payload) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(payload);
    }
    if (token) {
      headers.authorization = `Bearer ${token}`;
    }

    const req = http.request(
      { hostname: '127.0.0.1', port, path, method, headers },
      (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          // A route that doesn't exist (or a server error) returns Express's
          // default HTML error page, not JSON — parse defensively so that
          // case surfaces as a normal statusCode assertion failure instead of
          // an uncaught exception inside this event handler that hangs the
          // test forever (the throw here can't reject the promise above).
          let json: unknown;
          if (data) {
            try {
              json = JSON.parse(data);
            } catch {
              json = { nonJsonBody: data };
            }
          }
          resolve({ statusCode: res.statusCode ?? 0, json });
        });
      },
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// Real-world case that motivated this: a collector owns both the original
// 2000 US pressing and a 2020 reissue of the same album ("Rated R" by Queens
// of the Stone Age) — two distinct MusicBrainz releases sharing one title.
// The old artist+title-only dedup made it impossible to store both.
test('allows adding two different pressings (distinct musicBrainzId) of the same artist + title', async () => {
  const { server, port } = await startTestServer();

  try {
    const original = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'original-pressing',
      artist: 'Queens of the Stone Age',
      title: 'Rated R',
      musicBrainzId: 'mbid-us-2000-original',
      dateAdded: Date.now(),
    });
    assert.equal(original.statusCode, 201);

    const reissue = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'reissue-pressing',
      artist: 'Queens of the Stone Age',
      title: 'Rated R',
      musicBrainzId: 'mbid-2020-reissue',
      dateAdded: Date.now(),
    });
    assert.equal(
      reissue.statusCode,
      201,
      'a different pressing of the same album (distinct musicBrainzId) must be allowed',
    );
  } finally {
    await closeServer(server);
  }
});

test('still blocks adding the exact same musicBrainzId twice for one user', async () => {
  const { server, port } = await startTestServer();

  try {
    const first = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'first-add',
      artist: 'Rihanna',
      title: 'Rated R',
      musicBrainzId: 'mbid-rihanna-rated-r',
      dateAdded: Date.now(),
    });
    assert.equal(first.statusCode, 201);

    const duplicate = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'second-add-same-pressing',
      artist: 'Rihanna',
      title: 'Rated R',
      musicBrainzId: 'mbid-rihanna-rated-r',
      dateAdded: Date.now(),
    });
    assert.equal(duplicate.statusCode, 409);
  } finally {
    await closeServer(server);
  }
});

test('falls back to artist + title dedup when neither record has a musicBrainzId', async () => {
  const { server, port } = await startTestServer();

  try {
    const first = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'manual-add-1',
      artist: 'Some Local Band',
      title: 'Self-Released Tape',
      dateAdded: Date.now(),
    });
    assert.equal(first.statusCode, 201);

    const duplicate = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'manual-add-2',
      artist: 'some local band',
      title: 'self-released tape',
      dateAdded: Date.now(),
    });
    assert.equal(
      duplicate.statusCode,
      409,
      'without a musicBrainzId on either side, the legacy artist+title guard should still apply',
    );
  } finally {
    await closeServer(server);
  }
});

// --- Per-user scoping ------------------------------------------------------

test('a user only sees their own records', async () => {
  const { server, port } = await startTestServer();

  try {
    const added = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'a-private-record',
      artist: 'Boards of Canada',
      title: 'Music Has the Right to Children',
      musicBrainzId: 'mbid-mhtrtc',
      dateAdded: Date.now(),
    });
    assert.equal(added.statusCode, 201);

    const asA = await requestJson(port, '/api/collection', 'GET', 'token-a');
    assert.equal(asA.statusCode, 200);
    assert.ok(
      asA.json.some((r: any) => r.id === 'a-private-record'),
      "user A's own record must appear in their collection",
    );

    const asB = await requestJson(port, '/api/collection', 'GET', 'token-b');
    assert.equal(asB.statusCode, 200);
    assert.ok(
      !asB.json.some((r: any) => r.id === 'a-private-record'),
      "user A's record must not leak into user B's collection",
    );
  } finally {
    await closeServer(server);
  }
});

test('two different users can each own the same pressing', async () => {
  const { server, port } = await startTestServer();

  try {
    const forA = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'a-copy-of-loveless',
      artist: 'My Bloody Valentine',
      title: 'Loveless',
      musicBrainzId: 'mbid-loveless-1991',
      dateAdded: Date.now(),
    });
    assert.equal(forA.statusCode, 201);

    const forB = await requestJson(port, '/api/collection', 'POST', 'token-b', {
      id: 'b-copy-of-loveless',
      artist: 'My Bloody Valentine',
      title: 'Loveless',
      musicBrainzId: 'mbid-loveless-1991',
      dateAdded: Date.now(),
    });
    assert.equal(
      forB.statusCode,
      201,
      "dedup must be per-user — B owning the same pressing as A is not a duplicate in B's collection",
    );
  } finally {
    await closeServer(server);
  }
});

test("a user cannot delete another user's record", async () => {
  const { server, port } = await startTestServer();

  try {
    const added = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'a-record-b-wants-gone',
      artist: 'Aphex Twin',
      title: 'Selected Ambient Works 85-92',
      musicBrainzId: 'mbid-saw-85-92',
      dateAdded: Date.now(),
    });
    assert.equal(added.statusCode, 201);

    await requestJson(port, '/api/collection/a-record-b-wants-gone', 'DELETE', 'token-b');

    const asA = await requestJson(port, '/api/collection', 'GET', 'token-a');
    assert.ok(
      asA.json.some((r: any) => r.id === 'a-record-b-wants-gone'),
      "user B's delete must not remove user A's record",
    );
  } finally {
    await closeServer(server);
  }
});

// --- Bulk clear --------------------------------------------------------

test("clearing the collection removes only the authenticated user's records", async () => {
  const { server, port } = await startTestServer();

  try {
    const forA = await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'a-record-to-clear',
      artist: 'Boards of Canada',
      title: 'Geogaddi',
      musicBrainzId: 'mbid-geogaddi',
      dateAdded: Date.now(),
    });
    assert.equal(forA.statusCode, 201);

    const forB = await requestJson(port, '/api/collection', 'POST', 'token-b', {
      id: 'b-record-untouched',
      artist: 'Boards of Canada',
      title: 'Geogaddi',
      musicBrainzId: 'mbid-geogaddi',
      dateAdded: Date.now(),
    });
    assert.equal(forB.statusCode, 201);

    const cleared = await requestJson(port, '/api/collection', 'DELETE', 'token-a');
    assert.equal(cleared.statusCode, 200);

    const asA = await requestJson(port, '/api/collection', 'GET', 'token-a');
    assert.equal(asA.json.length, 0, "clearing user A's collection must remove all of A's records");

    const asB = await requestJson(port, '/api/collection', 'GET', 'token-b');
    assert.ok(
      asB.json.some((r: any) => r.id === 'b-record-untouched'),
      "clearing user A's collection must not touch user B's records",
    );
  } finally {
    await closeServer(server);
  }
});

test('clearing the collection requires auth', async () => {
  const { server, port } = await startTestServer();

  try {
    const res = await requestJson(port, '/api/collection', 'DELETE', undefined);
    assert.equal(res.statusCode, 401);
  } finally {
    await closeServer(server);
  }
});

test('requests without a token are rejected before touching the collection', async () => {
  const { server, port } = await startTestServer();

  try {
    const res = await requestJson(port, '/api/collection', 'GET', undefined);
    assert.equal(res.statusCode, 401);
  } finally {
    await closeServer(server);
  }
});

// --- Bulk import ---------------------------------------------------------

test('POST /api/collection/import adds every new record in one request', async () => {
  const { server, port } = await startTestServer();

  try {
    const res = await requestJson(port, '/api/collection/import', 'POST', 'token-a', {
      records: [
        { id: 'import-1', artist: 'Boards of Canada', title: 'Geogaddi', musicBrainzId: 'mbid-geogaddi', dateAdded: Date.now() },
        { id: 'import-2', artist: 'Aphex Twin', title: 'Selected Ambient Works 85-92', musicBrainzId: 'mbid-saw', dateAdded: Date.now() },
      ],
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json.added, 2);
    assert.equal(res.json.duplicates, 0);

    const asA = await requestJson(port, '/api/collection', 'GET', 'token-a');
    assert.ok(asA.json.some((r: any) => r.id === 'import-1'));
    assert.ok(asA.json.some((r: any) => r.id === 'import-2'));
  } finally {
    await closeServer(server);
  }
});

test('POST /api/collection/import skips duplicates and still adds the rest', async () => {
  const { server, port } = await startTestServer();

  try {
    await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'existing',
      artist: 'Rihanna',
      title: 'Rated R',
      musicBrainzId: 'mbid-rihanna-rated-r',
      dateAdded: Date.now(),
    });

    const res = await requestJson(port, '/api/collection/import', 'POST', 'token-a', {
      records: [
        { id: 'dupe-of-existing', artist: 'Rihanna', title: 'Rated R', musicBrainzId: 'mbid-rihanna-rated-r', dateAdded: Date.now() },
        { id: 'import-new', artist: 'Portishead', title: 'Dummy', musicBrainzId: 'mbid-dummy', dateAdded: Date.now() },
      ],
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json.added, 1);
    assert.equal(res.json.duplicates, 1);

    const asA = await requestJson(port, '/api/collection', 'GET', 'token-a');
    assert.ok(
      asA.json.some((r: any) => r.id === 'import-new'),
      'the genuinely new import must be added',
    );
    assert.ok(
      !asA.json.some((r: any) => r.id === 'dupe-of-existing'),
      'the duplicate entry must not be inserted under its import id',
    );
  } finally {
    await closeServer(server);
  }
});

test('POST /api/collection/import is scoped to the authenticated user', async () => {
  const { server, port } = await startTestServer();

  try {
    await requestJson(port, '/api/collection/import', 'POST', 'token-a', {
      records: [{ id: 'a-only', artist: 'Slowdive', title: 'Souvlaki', musicBrainzId: 'mbid-souvlaki', dateAdded: Date.now() }],
    });

    const asB = await requestJson(port, '/api/collection', 'GET', 'token-b');
    assert.ok(
      !asB.json.some((r: any) => r.id === 'a-only'),
      "user A's import must not appear in user B's collection",
    );
  } finally {
    await closeServer(server);
  }
});

test('POST /api/collection/import requires auth', async () => {
  const { server, port } = await startTestServer();

  try {
    const res = await requestJson(port, '/api/collection/import', 'POST', undefined, { records: [] });
    assert.equal(res.statusCode, 401);
  } finally {
    await closeServer(server);
  }
});

// --- Cover picker ----------------------------------------------------------

// A real, decodable 1x1 transparent PNG — needed because the endpoint runs
// uploaded bytes through Jimp (for thumbnailing), so garbage base64 wouldn't
// exercise the success path.
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('PATCH /api/collection/:id/cover stores an uploaded photo and marks it user-sourced', async () => {
  const { server, port } = await startTestServer();

  try {
    await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'cover-upload-target',
      artist: 'Radiohead',
      title: 'In Rainbows',
      musicBrainzId: 'mbid-in-rainbows',
      dateAdded: Date.now(),
    });

    const patched = await requestJson(
      port,
      '/api/collection/cover-upload-target/cover',
      'PATCH',
      'token-a',
      { photo: TINY_PNG_BASE64 },
    );

    assert.equal(patched.statusCode, 200);
    assert.equal(patched.json.record.coverSource, 'user');
    assert.ok(
      patched.json.record.coverUrl?.includes('/covers/'),
      'coverUrl should point at the locally stored blob',
    );
    assert.ok(patched.json.record.thumbnailUrl, 'a thumbnail should be generated for the uploaded photo');
  } finally {
    await closeServer(server);
  }
});

test('PATCH /api/collection/:id/cover with {source: "musicbrainz"} reverts the flag without touching the stored photo', async () => {
  const { server, port } = await startTestServer();

  try {
    await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'cover-revert-target',
      artist: 'Portishead',
      title: 'Dummy',
      musicBrainzId: 'mbid-dummy-revert',
      dateAdded: Date.now(),
    });

    const uploaded = await requestJson(
      port,
      '/api/collection/cover-revert-target/cover',
      'PATCH',
      'token-a',
      { photo: TINY_PNG_BASE64 },
    );
    const uploadedCoverUrl = uploaded.json.record.coverUrl;

    const reverted = await requestJson(
      port,
      '/api/collection/cover-revert-target/cover',
      'PATCH',
      'token-a',
      { source: 'musicbrainz' },
    );

    assert.equal(reverted.statusCode, 200);
    assert.equal(reverted.json.record.coverSource, 'musicbrainz');
    assert.equal(
      reverted.json.record.coverUrl,
      uploadedCoverUrl,
      'reverting must not delete or change the previously stored photo — only the flag — so the user can toggle back again later',
    );
  } finally {
    await closeServer(server);
  }
});

test('PATCH /api/collection/:id/cover requires auth', async () => {
  const { server, port } = await startTestServer();

  try {
    const res = await requestJson(
      port,
      '/api/collection/some-id/cover',
      'PATCH',
      undefined,
      { photo: TINY_PNG_BASE64 },
    );
    assert.equal(res.statusCode, 401);
  } finally {
    await closeServer(server);
  }
});

test("a user cannot set another user's record cover", async () => {
  const { server, port } = await startTestServer();

  try {
    await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'a-owns-this-cover-target',
      artist: 'Aphex Twin',
      title: 'Drukqs',
      musicBrainzId: 'mbid-drukqs',
      dateAdded: Date.now(),
    });

    const res = await requestJson(
      port,
      '/api/collection/a-owns-this-cover-target/cover',
      'PATCH',
      'token-b',
      { photo: TINY_PNG_BASE64 },
    );
    assert.equal(res.statusCode, 404, "user B must not be able to modify user A's record");
  } finally {
    await closeServer(server);
  }
});

test('PATCH /api/collection/:id/cover rejects data that is not a decodable image', async () => {
  const { server, port } = await startTestServer();

  try {
    await requestJson(port, '/api/collection', 'POST', 'token-a', {
      id: 'cover-invalid-target',
      artist: 'Boards of Canada',
      title: 'Geogaddi',
      musicBrainzId: 'mbid-geogaddi-invalid',
      dateAdded: Date.now(),
    });

    const res = await requestJson(
      port,
      '/api/collection/cover-invalid-target/cover',
      'PATCH',
      'token-a',
      { photo: Buffer.from('not an image').toString('base64') },
    );
    assert.equal(res.statusCode, 400);
  } finally {
    await closeServer(server);
  }
});

// ── Saving an album with the editions the user ticked ──────────────────────

const GROUP = 'group-ok-computer';
const edition = (id: string, fields: Record<string, unknown> = {}) => ({
  artist: 'Radiohead',
  title: 'OK Computer',
  musicBrainzId: id,
  releaseGroupId: GROUP,
  releaseGroupTitle: 'OK Computer',
  format: '12" Vinyl',
  ...fields,
});
const photo = async () => (await new Jimp({ width: 90, height: 90, color: 0x336699ff }).getBuffer('image/jpeg')).toString('base64');

async function withCollection(
  run: (api: {
    save: (editions: unknown, extra?: Record<string, unknown>, token?: string) => ReturnType<typeof requestJson>;
    list: (token?: string) => Promise<any[]>;
    port: number;
  }) => Promise<void>,
): Promise<void> {
  db.exec('DELETE FROM collection');
  const { server, port } = await startTestServer();
  try {
    await run({
      port,
      save: (editions, extra = {}, token = 'token-a') =>
        requestJson(port, `/api/collection/albums/${GROUP}`, 'PUT', token, {
          artist: 'Radiohead',
          title: 'OK Computer',
          editions,
          ...extra,
        }),
      list: async (token = 'token-a') => (await requestJson(port, '/api/collection', 'GET', token)).json,
    });
  } finally {
    await closeServer(server);
  }
}

const insertRow = (fields: Record<string, unknown>) => {
  const row = { user_id: 'user-a', artist: 'Radiohead', title: 'OK Computer', date_added: 100, cover_source: 'musicbrainz', ...fields };
  const names = Object.keys(row);
  db.prepare(`INSERT INTO collection (${names.join(', ')}) VALUES (${names.map((n) => `@${n}`).join(', ')})`).run(row);
};
const mbids = (records: any[]) => records.map((r) => r.musicBrainzId).sort();

test('saving an album adds every ticked edition and drops the unticked ones', async () => {
  await withCollection(async ({ save, list }) => {
    assert.equal((await save([edition('lp'), edition('reissue')])).statusCode, 200);
    assert.deepEqual(mbids(await list()), ['lp', 'reissue']);
    const kept = (await list()).find((r) => r.musicBrainzId === 'lp');

    assert.equal((await save([edition('lp'), edition('cd')])).statusCode, 200);
    assert.deepEqual(mbids(await list()), ['cd', 'lp']);
    assert.equal((await list()).find((r) => r.musicBrainzId === 'lp').id, kept.id);
  });
});

test('choosing the edition of an album added from a photo keeps its photo and date', async () => {
  await withCollection(async ({ save, list }) => {
    insertRow({ id: 'from-tray', release_group_id: GROUP, thumbnail_url: '/covers/captures/1.jpg', phash: 'abc', date_added: 5 });
    assert.equal((await save([edition('lp')])).statusCode, 200);
    const records = await list();
    assert.equal(records.length, 1);
    assert.deepEqual(
      [records[0].id, records[0].musicBrainzId, records[0].format, records[0].thumbnailUrl, records[0].dateAdded],
      ['from-tray', 'lp', '12" Vinyl', '/covers/captures/1.jpg', 5],
    );
    assert.equal((db.prepare('SELECT phash FROM collection').get() as { phash: string }).phash, 'abc');
  });
});

test("unticking the edition that has the user's photo and notes moves them to one that stays", async () => {
  await withCollection(async ({ save, list }) => {
    insertRow({ id: 'keep', release_group_id: GROUP, musicbrainz_id: 'lp', date_added: 50 });
    insertRow({ id: 'drop', release_group_id: GROUP, musicbrainz_id: 'cd', date_added: 5, cover_source: 'user', cover_url: '/covers/mine.jpg', phash: 'abc', notes: 'signed' });
    assert.equal((await save([edition('lp')])).statusCode, 200);
    const records = await list();
    assert.equal(records.length, 1);
    assert.deepEqual(
      [records[0].id, records[0].coverUrl, records[0].coverSource, records[0].notes, records[0].dateAdded],
      ['keep', '/covers/mine.jpg', 'user', 'signed', 5],
    );
  });
});

test('the scanned photo becomes the cover of a new album, but never replaces one already there', async () => {
  await withCollection(async ({ save, list }) => {
    await save([edition('lp')], { photo: await photo() });
    const [first] = await list();
    assert.equal(first?.coverSource, 'user');
    await save([edition('lp'), edition('cd')], { photo: await photo() });
    const records = await list();
    assert.equal(records.find((r) => r.musicBrainzId === 'lp').coverUrl, first.coverUrl);
    assert.equal(records.find((r) => r.musicBrainzId === 'cd').coverSource, 'musicbrainz');
  });
});

test('choosing the official artwork keeps the scanned photo only as a fallback', async () => {
  await withCollection(async ({ save, list }) => {
    for (const editions of [[edition('lp', { coverUrl: 'https://coverartarchive.org/release/lp/front-500' })], []]) {
      db.exec('DELETE FROM collection');
      await save(editions, { photo: await photo(), coverSource: 'musicbrainz' });
      const [album] = await list();
      assert.equal(album.coverSource, 'musicbrainz');
      assert.match(album.coverUrl, /coverartarchive\.org/);
      assert.match(album.thumbnailUrl ?? '', /\/covers\/scans\//);
      // So scanning the same sleeve again finds it.
      assert.ok((db.prepare('SELECT phash FROM collection').get() as { phash: string | null }).phash);
    }
  });
});

test('an older record with no album id is taken over, not duplicated', async () => {
  await withCollection(async ({ save, list }) => {
    insertRow({ id: 'old', title: 'ok computer' });
    await save([edition('lp')]);
    const records = await list();
    assert.deepEqual(records.map((r) => [r.id, r.releaseGroupId, r.musicBrainzId]), [['old', GROUP, 'lp']]);
  });
});

test("saving an album never touches other albums or anyone else's records", async () => {
  await withCollection(async ({ save, list }) => {
    insertRow({ id: 'other-album', title: 'Kid A', release_group_id: 'group-kid-a', musicbrainz_id: 'kid' });
    insertRow({ id: 'other-user', user_id: 'user-b', release_group_id: GROUP, musicbrainz_id: 'cd' });
    await save([edition('lp')]);
    assert.deepEqual(mbids(await list()), ['kid', 'lp']);
    assert.deepEqual(mbids(await list('token-b')), ['cd']);
  });
});

test('saving nothing, or something that is not an edition, is refused and changes nothing', async () => {
  await withCollection(async ({ save, list }) => {
    insertRow({ id: 'mine', release_group_id: GROUP, musicbrainz_id: 'lp' });
    for (const editions of [[], undefined, 'lp', [null], [{ title: 'No id', artist: 'x' }]]) {
      assert.equal((await save(editions)).statusCode, 400);
    }
    assert.deepEqual(mbids(await list()), ['lp']);
    assert.equal((await save([edition('lp')], {}, 'nobody')).statusCode, 401);
  });
});

test('an album can be saved before its edition is known', async () => {
  await withCollection(async ({ save, list }) => {
    const res = await save([], { releaseDate: '1997-05-21', photo: await photo() });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json.records.length, 1);
    const [album] = await list();
    assert.deepEqual(
      [album.title, album.year, album.releaseGroupId, album.musicBrainzId, album.coverSource],
      ['OK Computer', '1997', GROUP, undefined, 'user'],
    );

    await save([edition('lp')]);
    const records = await list();
    assert.deepEqual(records.map((r) => [r.id, r.musicBrainzId, r.coverUrl]), [[album.id, 'lp', album.coverUrl]]);
  });
});

test('a reissue still knows the year the album first came out', async () => {
  await withCollection(async ({ save, list, port }) => {
    db.prepare(
      `INSERT OR REPLACE INTO release_group_cache (release_group_id, available_formats, raw_releases, fetched_at)
       VALUES (?, '[]', ?, 0)`,
    ).run(GROUP, JSON.stringify([{ id: 'reissue', date: '2017-06-23' }, { id: 'lp', date: '1997-05-21' }, { id: 'x' }, { id: 'y', date: '' }]));
    await save([edition('reissue', { year: '2017' })]);
    assert.deepEqual((await list()).map((r) => [r.year, r.albumYear]), [['2017', '1997']]);

    await requestJson(port, '/api/collection', 'DELETE', 'token-a');
    await requestJson(port, '/api/collection', 'POST', 'token-a', { id: 'quick', ...edition('reissue', { year: '2017' }) });
    assert.deepEqual((await list()).map((r) => r.albumYear), ['1997']);
  });
});

// ── What each pressing's vinyl looks like ──────────────────────────────────

const RED = { kind: 'splatter', main: '#d7263d', second: '#f4f1ea' };
const colourIn = (port: number, id: string, vinyl: unknown, token = 'token-a') =>
  requestJson(port, `/api/collection/${id}/vinyl`, 'PATCH', token, { vinyl });
const vinylOf = (records: any[]) => Object.fromEntries(records.map((r) => [r.musicBrainzId ?? r.id, r.vinyl]));

test("colouring one pressing leaves the album's other pressings alone", async () => {
  await withCollection(async ({ save, list, port }) => {
    const { records } = (await save([edition('lp'), edition('reissue')])).json;
    const reissue = records.find((r: any) => r.musicBrainzId === 'reissue');
    const res = await colourIn(port, reissue.id, RED);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json.record.vinyl, RED);
    assert.deepEqual(vinylOf(await list()), { lp: undefined, reissue: RED });
    assert.equal((await colourIn(port, reissue.id, null)).statusCode, 200);
    assert.deepEqual(vinylOf(await list()), { lp: undefined, reissue: undefined });
  });
});

test('a vinyl look that cannot be drawn is refused', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'mine', musicbrainz_id: 'lp' });
    for (const bad of [undefined, 'red', { ...RED, kind: 'glitter' }, { ...RED, main: 'red' }, { kind: 'solid', main: '#d7263d' }]) {
      assert.equal((await colourIn(port, 'mine', bad)).statusCode, 400);
    }
    assert.deepEqual(vinylOf(await list()), { lp: undefined });
  });
});

test("nobody can colour someone else's record", async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'mine', musicbrainz_id: 'lp' });
    const res = await colourIn(port, 'mine', RED, 'token-b');
    assert.deepEqual([res.statusCode, res.json], [404, { error: 'Record not found' }]);
    assert.deepEqual(vinylOf(await list()), { lp: undefined });
  });
});

test("a vinyl's look stays with its pressing, and isn't passed on when another replaces it", async () => {
  await withCollection(async ({ save, list, port }) => {
    insertRow({ id: 'mine', musicbrainz_id: 'red-lp', release_group_id: GROUP });
    assert.equal((await colourIn(port, 'mine', RED)).statusCode, 200);
    await save([edition('black-lp')]);
    assert.deepEqual(vinylOf(await list()), { 'black-lp': undefined });
  });
});

test('saying which edition a record is keeps the look it was given', async () => {
  await withCollection(async ({ save, list, port }) => {
    insertRow({ id: 'mine', release_group_id: GROUP });
    assert.equal((await colourIn(port, 'mine', RED)).statusCode, 200);
    await save([edition('red-lp')]);
    assert.deepEqual(vinylOf(await list()), { 'red-lp': RED });
  });
});

const addWithVinyl = (port: number, editions: unknown[], vinyl: unknown) =>
  requestJson(port, `/api/collection/albums/${GROUP}`, 'PUT', 'token-a', { artist: 'Radiohead', title: 'OK Computer', editions, vinyl });

test('an album can be added with its vinyl already set, with or without an edition', async () => {
  for (const editions of [[edition('lp')], []]) {
    await withCollection(async ({ list, port }) => {
      const res = await addWithVinyl(port, editions, RED);
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.json.records[0].vinyl, RED);
      assert.deepEqual((await list())[0].vinyl, RED);
    });
  }
});

test('vinyl set while adding another edition leaves the owned one alone', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'mine', musicbrainz_id: 'lp', release_group_id: GROUP });
    await addWithVinyl(port, [edition('lp'), edition('reissue')], RED);
    assert.deepEqual(vinylOf(await list()), { lp: undefined, reissue: RED });
  });
});

test('vinyl set while choosing an edition replaces the look the record had, even with plain black', async () => {
  const blue = { ...RED, main: '#2b59c3' };
  for (const [chosen, expected] of [[blue, blue], [null, undefined]]) {
    await withCollection(async ({ list, port }) => {
      insertRow({ id: 'mine', release_group_id: GROUP });
      await colourIn(port, 'mine', RED);
      await addWithVinyl(port, [edition('lp')], chosen);
      assert.deepEqual(vinylOf(await list()), { lp: expected });
    });
  }
});

test('an album saved without a match can have its vinyl set too', async () => {
  await withCollection(async ({ list, port }) => {
    const res = await requestJson(port, '/api/collection/unmatched', 'POST', 'token-a', { artist: 'A', title: 'B', vinyl: RED });
    assert.equal(res.statusCode, 201);
    assert.deepEqual((await list())[0].vinyl, RED);
  });
});

test('nothing is added when its vinyl cannot be drawn', async () => {
  await withCollection(async ({ list, port }) => {
    const bad = { ...RED, kind: 'glitter' };
    assert.equal((await addWithVinyl(port, [edition('lp')], bad)).statusCode, 400);
    const unmatched = await requestJson(port, '/api/collection/unmatched', 'POST', 'token-a', { artist: 'A', title: 'B', vinyl: bad });
    assert.equal(unmatched.statusCode, 400);
    assert.deepEqual(await list(), []);
  });
});

test('an imported backup brings back vinyl looks, ignoring ones that make no sense', async () => {
  await withCollection(async ({ list, port }) => {
    const records = [
      { ...edition('lp'), id: 'one', vinyl: RED },
      { ...edition('reissue'), id: 'two', vinyl: { kind: 'glitter' } },
    ];
    assert.equal((await requestJson(port, '/api/collection/import', 'POST', 'token-a', { records })).json.added, 2);
    assert.deepEqual(vinylOf(await list()), { lp: RED, reissue: undefined });
  });
});

// ── When each pressing was added ───────────────────────────────────────────

const redate = (port: number, id: string, dateAdded: unknown, token = 'token-a') =>
  requestJson(port, `/api/collection/${id}/date-added`, 'PATCH', token, { dateAdded });
const datesOf = (records: any[]) => Object.fromEntries(records.map((r) => [r.musicBrainzId ?? r.id, r.dateAdded]));

test("changing when one pressing was added leaves the album's other pressings alone", async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'one', musicbrainz_id: 'lp', release_group_id: GROUP });
    insertRow({ id: 'two', musicbrainz_id: 'reissue', release_group_id: GROUP });
    const before = datesOf(await list());
    // Before 1970, which is a negative number.
    const bought = Date.UTC(1965, 5, 1);
    const res = await redate(port, 'two', bought);
    assert.equal(res.statusCode, 200);
    assert.equal(res.json.record.dateAdded, bought);
    assert.deepEqual(datesOf(await list()), { ...before, reissue: bought });
  });
});

test('a date that makes no sense is refused', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'mine', musicbrainz_id: 'lp' });
    const before = datesOf(await list());
    const nextWeek = Date.now() + 7 * 24 * 60 * 60 * 1000;
    for (const bad of [undefined, null, '2020-01-01', 1.5, nextWeek, Date.UTC(1800, 0, 1)]) {
      const res = await redate(port, 'mine', bad);
      assert.deepEqual([res.statusCode, Object.keys(res.json)], [400, ['error']], String(bad));
    }
    assert.deepEqual(datesOf(await list()), before);
  });
});

test("nobody can change when someone else's record was added", async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'mine', musicbrainz_id: 'lp' });
    const before = datesOf(await list());
    const res = await redate(port, 'mine', Date.UTC(2020, 0, 1), 'token-b');
    assert.deepEqual([res.statusCode, res.json], [404, { error: 'Record not found' }]);
    assert.deepEqual(datesOf(await list()), before);
  });
});

// ── Albums saved without a MusicBrainz match ───────────────────────────────

const saveUnmatched = (port: number, body: Record<string, unknown>, token = 'token-a') =>
  requestJson(port, '/api/collection/unmatched', 'POST', token, body);
const matchTo = (port: number, id: string, fields: Record<string, unknown> = {}, token = 'token-a') =>
  requestJson(port, `/api/collection/${id}/match`, 'POST', token, {
    releaseGroupId: GROUP,
    artist: 'Radiohead',
    title: 'OK Computer',
    releaseDate: '1997-05-21',
    ...fields,
  });

test('an album MusicBrainz does not have is saved with the approved title, artist and photo', async () => {
  await withCollection(async ({ list, port }) => {
    const res = await saveUnmatched(port, { artist: ' Radio Head ', title: 'OK Computer ', photo: await photo() });
    assert.equal(res.statusCode, 201);
    const [record] = await list();
    assert.deepEqual(
      [record.id, record.artist, record.title, record.releaseGroupId, record.coverSource],
      [res.json.record.id, 'Radio Head', 'OK Computer', undefined, 'user'],
    );
    assert.match(record.coverUrl, /\/covers\//);
    assert.ok((db.prepare('SELECT phash FROM collection').get() as { phash: string }).phash, 'the next scan should recognise it');
  });
});

test('an unmatched album still saves when it has no usable photo', async () => {
  await withCollection(async ({ list, port }) => {
    assert.equal((await saveUnmatched(port, { artist: 'A', title: 'No photo' })).statusCode, 201);
    assert.equal((await saveUnmatched(port, { artist: 'A', title: 'Bad photo', photo: 'bm90IGEgcGhvdG8=' })).statusCode, 201);
    assert.deepEqual((await list()).map((r) => r.coverSource), ['musicbrainz', 'musicbrainz']);
  });
});

test('an unmatched album needs a title and artist, and cannot be one you already have', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'mine', release_group_id: GROUP, musicbrainz_id: 'lp' });
    for (const body of [{ artist: 'A' }, { title: 'T' }, { artist: ' ', title: 'T' }]) {
      assert.equal((await saveUnmatched(port, body)).statusCode, 400);
    }
    const duplicate = await saveUnmatched(port, { artist: 'radiohead', title: 'ok computer' });
    assert.equal(duplicate.statusCode, 409);
    assert.equal(duplicate.json.record.id, 'mine');
    assert.equal((await list()).length, 1);
    assert.equal((await saveUnmatched(port, { artist: 'radiohead', title: 'ok computer' }, 'token-b')).statusCode, 201);
  });
});

test('matching an album links it and keeps its photo, date and notes', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'un', artist: 'Radio Head', title: 'OK Computter', cover_url: '/covers/mine.jpg', cover_source: 'user', phash: 'abc', notes: 'signed', date_added: 5 });
    const res = await matchTo(port, 'un');
    assert.equal(res.statusCode, 200);
    const [record] = await list();
    assert.deepEqual(
      [record.id, record.releaseGroupId, record.artist, record.title, record.releaseGroupTitle, record.year],
      ['un', GROUP, 'Radiohead', 'OK Computer', 'OK Computer', '1997'],
    );
    assert.deepEqual([record.coverUrl, record.coverSource, record.notes, record.dateAdded], ['/covers/mine.jpg', 'user', 'signed', 5]);
    assert.deepEqual(res.json.records.map((r: any) => r.id), ['un']);
  });
});

test('matching an album with no photo gives it the official cover', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'un', title: 'OK Computter' });
    assert.equal((await matchTo(port, 'un')).statusCode, 200);
    assert.equal((await list())[0].coverUrl, `https://coverartarchive.org/release-group/${GROUP}/front-500`);
  });
});

test('matching to an album you already have joins them, instead of owning it twice', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'lp', release_group_id: GROUP, musicbrainz_id: 'lp', date_added: 50 });
    insertRow({ id: 'un', title: 'OK Computter', cover_url: '/covers/mine.jpg', cover_source: 'user', date_added: 5 });
    const res = await matchTo(port, 'un');
    assert.equal(res.statusCode, 200);
    const records = await list();
    assert.deepEqual(records.map((r) => [r.id, r.musicBrainzId, r.coverUrl, r.dateAdded]), [['lp', 'lp', '/covers/mine.jpg', 5]]);
    assert.deepEqual(res.json.records.map((r: any) => r.id), ['lp']);
  });
});

test('every edition of an unlinked album is matched together', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'a', title: 'OK Computter', musicbrainz_id: 'lp' });
    insertRow({ id: 'b', title: 'ok computter', musicbrainz_id: 'cd' });
    insertRow({ id: 'other', title: 'Kid A' });
    assert.equal((await matchTo(port, 'a')).statusCode, 200);
    const linked = Object.fromEntries((await list()).map((r) => [r.id, r.releaseGroupId]));
    assert.deepEqual(linked, { a: GROUP, b: GROUP, other: undefined });
  });
});

test('only your own unmatched albums can be matched, and only to a real album', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'un', title: 'Mystery' });
    insertRow({ id: 'linked', title: 'Kid A', release_group_id: 'group-kid-a' });
    assert.equal((await matchTo(port, 'un', { releaseGroupId: '' })).statusCode, 400);
    assert.equal((await matchTo(port, 'linked')).statusCode, 409);
    assert.equal((await matchTo(port, 'un', {}, 'token-b')).statusCode, 404);
    assert.deepEqual((await list()).map((r) => r.title).sort(), ['Kid A', 'Mystery']);
  });
});

// ── Undoing a match ────────────────────────────────────────────────────────

const unmatch = (port: number, id: string, token = 'token-a') =>
  requestJson(port, `/api/collection/${id}/unmatch`, 'POST', token);
const rowOf = (id: string) => db.prepare('SELECT * FROM collection WHERE id = ?').get(id) as Record<string, unknown>;
const MINE = { cover_url: '/covers/scans/mine.jpg', cover_source: 'user', phash: 'mine' };

test('undoing a match brings back the album exactly as it was before', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'un', artist: 'Radio Head', title: 'OK Computter', notes: 'signed', date_added: 5, ...MINE });
    const before = rowOf('un');
    await matchTo(port, 'un');
    const [matched] = await list();
    assert.deepEqual([matched.matchedFrom?.artist, matched.matchedFrom?.title, matched.matchedFrom?.joined], ['Radio Head', 'OK Computter', false]);

    const res = await unmatch(port, 'un');
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json.records.map((r: any) => [r.id, r.title, r.releaseGroupId]), [['un', 'OK Computter', undefined]]);
    assert.deepEqual(rowOf('un'), before);
    assert.equal((await matchTo(port, 'un', { releaseGroupId: 'group-right' })).statusCode, 200, 'it can be matched again');
  });
});

test('undoing a match keeps what the user changed since, and drops the wrong editions', async () => {
  await withCollection(async ({ save, list, port }) => {
    insertRow({ id: 'un', title: 'OK Computter', date_added: 5, ...MINE });
    await matchTo(port, 'un');
    await save([edition('lp', { thumbnailUrl: 'https://coverartarchive.org/wrong.jpg' }), edition('cd')]);
    await requestJson(port, '/api/collection/un/date-added', 'PATCH', 'token-a', { dateAdded: 3 });
    await requestJson(port, '/api/collection/un/vinyl', 'PATCH', 'token-a', { vinyl: RED });
    db.prepare("UPDATE collection SET phash = 'wrong cover' WHERE id <> 'un'").run();

    assert.equal((await unmatch(port, 'un')).statusCode, 200);
    const records = await list();
    assert.equal(records.length, 1);
    const [{ id, title, musicBrainzId, format, thumbnailUrl, coverUrl, dateAdded, vinyl }] = records;
    assert.deepEqual(
      { id, title, musicBrainzId, format, thumbnailUrl, coverUrl, dateAdded, vinyl },
      { id: 'un', title: 'OK Computter', musicBrainzId: undefined, format: undefined, thumbnailUrl: undefined, coverUrl: MINE.cover_url, dateAdded: 3, vinyl: RED },
    );
    assert.equal(rowOf('un').phash, 'mine');
  });
});

test('undoing a match that joined two albums separates them again', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'lp', release_group_id: GROUP, musicbrainz_id: 'lp', album_year: '1997', date_added: 50, cover_url: 'https://x.test/lp.jpg', phash: 'official' });
    insertRow({ id: 'un', title: 'Kid Eh', date_added: 5, notes: 'signed', vinyl: JSON.stringify(RED), ...MINE });
    const before = [rowOf('lp'), rowOf('un')];
    await matchTo(port, 'un');
    const [joined] = await list();
    assert.deepEqual([joined.id, joined.matchedFrom?.title, joined.matchedFrom?.joined], ['lp', 'Kid Eh', true]);

    const res = await unmatch(port, 'lp');
    assert.deepEqual(res.json.records.map((r: any) => r.id), ['un'], 'it answers with the album to match again');
    assert.deepEqual([rowOf('lp'), rowOf('un')], before);
  });
});

test('separating two albums leaves changes made since they were joined', async () => {
  await withCollection(async ({ save, list, port }) => {
    insertRow({ id: 'lp', release_group_id: GROUP, musicbrainz_id: 'lp', date_added: 50, cover_url: 'https://x.test/lp.jpg' });
    insertRow({ id: 'un', title: 'Kid Eh', date_added: 5, ...MINE });
    await matchTo(port, 'un');
    await requestJson(port, '/api/collection/lp/date-added', 'PATCH', 'token-a', { dateAdded: 7 });
    // The joined album's record gives way to another edition, and what it remembers goes along.
    await save([edition('lp'), edition('cd')]);
    await save([edition('cd')]);

    assert.equal((await unmatch(port, (await list())[0].id)).statusCode, 200);
    const found = Object.fromEntries((await list()).map((r) => [r.title, [r.musicBrainzId, r.dateAdded]]));
    assert.deepEqual(found, { 'OK Computer': ['cd', 7], 'Kid Eh': [undefined, 5] });
  });
});

test('matches are undone one at a time, latest first', async () => {
  await withCollection(async ({ list, port }) => {
    insertRow({ id: 'first', title: 'First', date_added: 1 });
    insertRow({ id: 'second', title: 'Second', date_added: 2 });
    await matchTo(port, 'first');
    await matchTo(port, 'second');
    assert.equal((await list())[0].matchedFrom?.title, 'Second');
    await unmatch(port, 'first');
    assert.deepEqual((await list()).map((r) => [r.id, r.title, r.matchedFrom?.title]), [['second', 'Second', undefined], ['first', 'OK Computer', 'First']]);
    await unmatch(port, 'first');
    assert.deepEqual((await list()).map((r) => r.title), ['Second', 'First']);
  });
});

test('an album saved as the wrong one from the start can be unmatched too', async () => {
  await withCollection(async ({ save, list, port }) => {
    await save([], { photo: await photo(), releaseDate: '1997-05-21' });
    await save([edition('lp'), edition('cd')]);
    const [{ coverUrl, dateAdded }] = (await list()).filter((r) => r.coverSource === 'user');
    const { id } = (await list())[0];
    assert.equal((await unmatch(port, id)).statusCode, 200);
    const records = await list();
    assert.deepEqual(
      records.map((r) => [r.artist, r.title, r.releaseGroupId, r.releaseGroupTitle, r.musicBrainzId, r.year, r.format, r.coverUrl, r.dateAdded]),
      [['Radiohead', 'OK Computer', undefined, undefined, undefined, undefined, undefined, coverUrl, dateAdded]],
    );
  });
});

test('unmatching drops the wrong official cover, but not a photo from "Add many"', async () => {
  await withCollection(async ({ port }) => {
    insertRow({ id: 'official', release_group_id: 'g1', title: 'A', cover_url: 'https://coverartarchive.org/a', thumbnail_url: '/covers/covers/rg-g1.jpg', phash: 'wrong' });
    insertRow({ id: 'tray', release_group_id: 'g2', title: 'B', cover_url: 'https://coverartarchive.org/b', thumbnail_url: '/covers/captures/1.jpg', phash: 'mine' });
    await unmatch(port, 'official');
    await unmatch(port, 'tray');
    const covers = (id: string) => [rowOf(id).cover_url, rowOf(id).thumbnail_url, rowOf(id).cover_source, rowOf(id).phash];
    assert.deepEqual(covers('official'), [null, null, 'musicbrainz', null]);
    assert.deepEqual(covers('tray'), ['/covers/captures/1.jpg', null, 'user', 'mine']);
  });
});

test('an unmatched album never disappears into another album with the same name', async () => {
  await withCollection(async ({ port }) => {
    insertRow({ id: 'blue', artist: 'Weezer', title: 'Weezer', release_group_id: 'blue' });
    insertRow({ id: 'green', artist: 'Weezer', title: 'Weezer', release_group_id: 'green' });
    await unmatch(port, 'blue');
    assert.equal(rowOf('blue').title, 'Weezer (unmatched)');
    assert.equal(rowOf('green').title, 'Weezer');
  });
});

test('only your own matched albums can be unmatched', async () => {
  await withCollection(async ({ port }) => {
    insertRow({ id: 'mine', release_group_id: GROUP });
    insertRow({ id: 'un', title: 'Mystery' });
    assert.equal((await unmatch(port, 'mine', 'token-b')).statusCode, 404);
    assert.equal((await unmatch(port, 'un')).statusCode, 409);
    assert.equal(rowOf('mine').release_group_id, GROUP);
  });
});
