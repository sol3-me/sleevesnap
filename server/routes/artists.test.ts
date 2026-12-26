import express from 'express';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { ListeningLinks } from '../services/search/listeningLinks.js';
import { createSimilarArtists } from '../services/similarArtists.js';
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
    createArtistsRouter(
      createSimilarArtists(async (url, init) => {
        asked.push(new URL(String(url)));
        sent.push(new Headers(init?.headers));
        return answer();
      }),
    ),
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

/** Starts the route with a stand-in for looking up an album's artist. */
async function askWho(findArtist: (albumId: string) => Promise<{ id: string; name: string } | null>, albumIds: string[]) {
  const app = express();
  app.use('/api/artists', createArtistsRouter(undefined, findArtist));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const answers: Array<{ status: number; body: any }> = [];
    for (const albumId of albumIds) {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/artists/of-album/${albumId}`);
      answers.push({ status: res.status, body: await res.json().catch(() => null) });
    }
    return answers;
  } finally {
    server.close();
  }
}

test('says who an album is by, and only asks MusicBrainz once', async () => {
  const asked: string[] = [];
  const findArtist = async (albumId: string) => {
    asked.push(albumId);
    return { id: GOJIRA, name: 'Gojira' };
  };
  const answers = await askWho(findArtist, [idFor(1), idFor(1)]);
  assert.deepEqual(answers, Array(2).fill({ status: 200, body: { artist: { id: GOJIRA, name: 'Gojira' } } }));
  assert.deepEqual(asked, [idFor(1)]);
});

test("an album by various artists, or that's gone, is by no one", async () => {
  const various = await askWho(async () => ({ id: VARIOUS_ARTISTS, name: 'Various Artists' }), [idFor(1)]);
  const gone = await askWho(async () => null, [idFor(1)]);
  assert.deepEqual([...various, ...gone], Array(2).fill({ status: 200, body: { artist: null } }));
});

test('asking who an album is by needs a real id, and says when MusicBrainz fails', async () => {
  const fails = async () => {
    throw new Error('busy');
  };
  assert.deepEqual((await askWho(fails, ['nonsense', idFor(1)])).map(({ status }) => status), [400, 502]);
});

/** Starts the route with a stand-in for looking up where to listen to an artist. */
async function askWhereToListen(findLinks: (artistId: string) => Promise<ListeningLinks>, artistId: string) {
  const app = express();
  app.use('/api/artists', createArtistsRouter(undefined, undefined, findLinks));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/artists/${artistId}/listening-links`);
    return { status: res.status, body: await res.json().catch(() => null) };
  } finally {
    server.close();
  }
}

test('says where to listen to an artist', async () => {
  const links = { spotify: 'https://open.spotify.com/artist/abc' };
  const asked: string[] = [];
  const findLinks = async (artistId: string) => {
    asked.push(artistId);
    return links;
  };
  assert.deepEqual(await askWhereToListen(findLinks, GOJIRA.toUpperCase()), { status: 200, body: { listeningLinks: links } });
  assert.deepEqual(asked, [GOJIRA]);
});

test('asking where to listen needs a real id, and says when MusicBrainz fails', async () => {
  const fails = async () => {
    throw new Error('busy');
  };
  assert.equal((await askWhereToListen(fails, 'not-an-id')).status, 400);
  assert.equal((await askWhereToListen(fails, GOJIRA)).status, 502);
});
