import express from 'express';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createArtistsRouter } from './artists.js';

const MASTODON = 'bc5e2ad6-0a4a-4d90-b911-e9a7e6861727';
const GOJIRA = '1c5efd53-d6b6-4d63-9d22-a15025cf5f07';
const VARIOUS_ARTISTS = '89ad4ac3-39f7-470e-963a-56509c546377';
const idFor = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Starts the route with a stand-in for ListenBrainz, and records what it was asked. */
async function withRoute(
  answer: () => Response | Promise<Response>,
  run: (get: (path: string) => Promise<{ status: number; body: any }>, asked: URL[], sent: Headers[]) => Promise<void>,
) {
  const asked: URL[] = [];
  const sent: Headers[] = [];
  const app = express();
  app.use(
    '/api/artists',
    createArtistsRouter(async (url, init) => {
      asked.push(new URL(String(url)));
      sent.push(new Headers(init?.headers));
      return answer();
    }),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(async (path) => {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/artists/${path}`);
      return { status: res.status, body: await res.json() };
    }, asked, sent);
  } finally {
    server.close();
  }
}

test('lists similar artists, closest first', async () => {
  const answer = () =>
    Response.json([
      { artist_mbid: idFor(1), name: 'Metallica', score: 2872, comment: '' },
      { artist_mbid: GOJIRA, name: 'Gojira', score: 2502 },
    ]);
  await withRoute(answer, async (get, asked) => {
    const { status, body } = await get(`${MASTODON}/similar`);
    assert.equal(status, 200);
    assert.deepEqual(body, { artists: [{ id: idFor(1), name: 'Metallica' }, { id: GOJIRA, name: 'Gojira' }] });
    assert.equal(asked[0]!.searchParams.get('artist_mbids'), MASTODON);
  });
});

test('tells ListenBrainz which app is asking and where to reach us, or it blocks us', async () => {
  await withRoute(() => Response.json([]), async (get, _asked, sent) => {
    await get(`${MASTODON}/similar`);
    assert.match(sent[0]!.get('User-Agent') ?? '', /^sleevesnap\/[\d.]+ \( https:\/\/github\.com\/sol3-me\/sleevesnap \)$/);
  });
});

test('shows at most 12, without the artist themselves, Various Artists or broken entries', async () => {
  const answer = () =>
    Response.json([
      { artist_mbid: MASTODON, name: 'Mastodon' },
      { artist_mbid: VARIOUS_ARTISTS, name: 'Various Artists' },
      { artist_mbid: '../evil', name: 'Bad id' },
      { artist_mbid: idFor(99) },
      null,
      ...Array.from({ length: 20 }, (_, i) => ({ artist_mbid: idFor(i), name: `Artist ${i}` })),
    ]);
  await withRoute(answer, async (get) => {
    const { body } = await get(`${MASTODON}/similar`);
    assert.deepEqual(body.artists?.map((a: { name: string }) => a.name), Array.from({ length: 12 }, (_, i) => `Artist ${i}`));
  });
});

test('asks ListenBrainz once per artist', async () => {
  await withRoute(() => Response.json([{ artist_mbid: GOJIRA, name: 'Gojira' }]), async (get, asked) => {
    await get(`${MASTODON}/similar`);
    assert.equal((await get(`${MASTODON.toUpperCase()}/similar`)).status, 200);
    assert.equal(asked.length, 1);
  });
});

test('a failure is reported and tried again next time, not remembered', async () => {
  const failures = [
    () => new Response('busy', { status: 503 }),
    () => new Response('<html>', { status: 200 }),
    () => Response.json({ unexpected: true }),
    () => Promise.reject(new Error('offline')),
  ];
  for (const fail of failures) {
    let isWorking = false;
    const answer = () => (isWorking ? Response.json([{ artist_mbid: GOJIRA, name: 'Gojira' }]) : fail());
    await withRoute(answer, async (get) => {
      assert.equal((await get(`${MASTODON}/similar`)).status, 502);
      isWorking = true;
      assert.equal((await get(`${MASTODON}/similar`)).status, 200);
    });
  }
});

test('refuses anything that is not a MusicBrainz id without asking ListenBrainz', async () => {
  await withRoute(() => Response.json([]), async (get, asked) => {
    assert.equal((await get('not-an-id/similar')).status, 400);
    assert.equal(asked.length, 0);
  });
});
