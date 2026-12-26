import express from 'express';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

// db.ts reads CACHE_DB_PATH at module load time, so it must be set before
// the module (and anything that transitively imports it) is loaded.
const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-search-test-'));
process.env.CACHE_DB_PATH = path.join(scratchDir, 'cache.db');

// The gateway's outbound rate limiter reads this at module load time (see
// musicbrainzCatalogGateway.ts), so it must be set before that module (and
// anything that transitively imports it) loads — these tests mock fetch
// directly and don't need real inter-request spacing.
process.env.MUSICBRAINZ_MIN_REQUEST_INTERVAL_MS = '0';

const { db, initDb } = await import('../db.js');
const { searchReleasesByText, searchRouter } = await import('./search.js');

initDb();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Real /ws/2/release-group search responses for "queens of the stone age",
// captured live at offset 0/5/10 (limit=5 each), plus a consolidated map of
// real /ws/2/release?query=rgid:X responses (format info) used only by the
// GET .../releases (deliberate-expand) tests further down. Several of these
// candidates are digital-only tribute/parody releases with no vinyl or CD
// edition — real MusicBrainz data used to prove that Discover search returns
// every candidate unfiltered, without ever needing release-level data at
// search time, rather than dropping the ones that don't have a physical
// release.
function loadRgFixture(name: string) {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '__fixtures__', name), 'utf-8'));
}

const rgPage1 = loadRgFixture('release-group-search-qotsa-page1-real.json');
const rgPage2 = loadRgFixture('release-group-search-qotsa-page2-real.json');
const rgPage3 = loadRgFixture('release-group-search-qotsa-page3-real.json');
const rgReleasesById = loadRgFixture('release-group-releases-by-id-qotsa-real.json') as Record<string, unknown>;

// Real "Laminated Denim" case: exactly 1 release-group matches (both the
// exact-phrase and fallback AND-of-terms queries return the same single
// group), and its only 2 releases are both Digital Media — no vinyl or CD
// release exists for this album at all. This is the real report that started
// the client-side-filtering pivot: MusicBrainz's format data is incomplete
// (the user owns an actual vinyl pressing of this album), so Discover search
// must surface the release-group regardless — search no longer looks at
// format at all, but this stays as a regression guard against any future
// primary-type/format filtering silently dropping oddities like this one.
const laminatedDenimExact = loadRgFixture('release-group-search-laminated-denim-real.json');
const laminatedDenimFallback = loadRgFixture('release-group-search-laminated-denim-fallback-real.json');
const laminatedDenimReleases = loadRgFixture('release-releases-by-group-laminated-denim-real.json');

/** Mocks both /ws/2/release-group (paged by offset, from the three real page fixtures) and /ws/2/release?release-group=X (from the consolidated real releases-by-id fixture). */
function mockReleaseGroupEndpoints(): typeof fetch {
    return (async (input) => {
        const target =
            typeof input === 'string'
                ? input
                : input instanceof URL
                    ? input.toString()
                    : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            const offset = url.searchParams.get('offset');
            if (offset === '0') return jsonResponse(rgPage1);
            if (offset === '5') return jsonResponse(rgPage2);
            if (offset === '10') return jsonResponse(rgPage3);
            return jsonResponse({ count: rgPage1.count, offset: Number(offset), 'release-groups': [] });
        }

        if (url.pathname === '/ws/2/release') {
            const rgid = url.searchParams.get('release-group');
            if (rgid && rgReleasesById[rgid]) {
                return jsonResponse(rgReleasesById[rgid]);
            }
            return jsonResponse({ releases: [] });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;
}

const originalFetch = globalThis.fetch;

afterEach(() => {
    globalThis.fetch = originalFetch;
    // Tests search for the same things with different answers.
    db.exec('DELETE FROM musicbrainz_responses');
});

function jsonResponse(payload: unknown, status = 200): Response {
    return new Response(JSON.stringify(payload), {
        status,
        headers: {
            'content-type': 'application/json',
        },
    });
}

async function startTestServer(): Promise<{ server: http.Server; port: number }> {
    const app = express();
    app.use(express.json());
    app.use('/api/search', searchRouter);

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
    method: 'GET' | 'POST' = 'GET',
    body?: unknown,
): Promise<{ statusCode: number; json: any }> {
    return await new Promise((resolve, reject) => {
        const payload = body ? JSON.stringify(body) : undefined;

        const req = http.request(
            {
                hostname: '127.0.0.1',
                port,
                path,
                method,
                headers: payload
                    ? {
                        'content-type': 'application/json',
                        'content-length': Buffer.byteLength(payload),
                    }
                    : undefined,
            },
            (res) => {
                let data = '';
                res.setEncoding('utf8');
                res.on('data', (chunk) => {
                    data += chunk;
                });
                res.on('end', () => {
                    const json = data ? (JSON.parse(data) as unknown) : undefined;
                    resolve({ statusCode: res.statusCode ?? 0, json });
                });
            },
        );

        req.on('error', reject);

        if (payload) {
            req.write(payload);
        }

        req.end();
    });
}

test('GET group releases requests media and returns discogs master when available', async () => {
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string'
                ? input
                : input instanceof URL
                    ? input.toString()
                    : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release') {
            // Their search service is the first thing to be turned away when MusicBrainz is busy.
            assert.equal(url.searchParams.get('query'), null);
            assert.equal(url.searchParams.get('release-group'), 'test-group');
            assert.equal(url.searchParams.get('inc'), 'media artist-credits release-groups url-rels');
            return jsonResponse({
                releases: [
                    {
                        id: 'release-1',
                        title: 'Rated R',
                        date: '2000-06-06',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
                        'release-group': {
                            id: 'test-group',
                            title: 'Rated R',
                            'primary-type': 'Album',
                        },
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release-group/test-group') {
            assert.equal(url.searchParams.get('inc'), 'url-rels');
            return jsonResponse({
                relations: [{ type: 'discogs', url: { resource: 'https://www.discogs.com/master/22222' } }],
            });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups/test-group/releases');
        assert.equal(res.statusCode, 200);
        assert.equal(res.json.releaseGroupId, 'test-group');
        assert.equal(res.json.discogsMasterUrl, 'https://www.discogs.com/master/22222');
        assert.deepEqual(res.json.availableFormats, ['12" Vinyl']);
        assert.equal(res.json.releases[0].format, '12" Vinyl');
    } finally {
        await closeServer(server);
    }
});

test('GET group releases omits discogs master when only non-master discogs relation exists', async () => {
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string'
                ? input
                : input instanceof URL
                    ? input.toString()
                    : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'release-2',
                        title: 'Rated R',
                        media: [{ format: 'CD' }],
                        'artist-credit': [{ artist: { name: 'Rihanna' } }],
                        'release-group': { id: 'test-group-2', title: 'Rated R' },
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release-group/test-group-2') {
            return jsonResponse({
                relations: [{ type: 'discogs', url: { resource: 'https://www.discogs.com/release/123456' } }],
            });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups/test-group-2/releases');
        assert.equal(res.statusCode, 200);
        assert.equal(Object.prototype.hasOwnProperty.call(res.json, 'discogsMasterUrl'), false);
    } finally {
        await closeServer(server);
    }
});

// Regression test: a persistent MusicBrainz failure (e.g. 503 rate-limit)
// must not be swallowed into a false-success empty release list — that gets
// cached client-side for hours, making a real 29-release album look like it
// has zero releases. It must surface as a 502 so the client's existing
// "don't cache failed responses" logic actually kicks in.
test('GET group releases returns 502 (not a false-success empty list) when MusicBrainz keeps failing', async () => {
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string'
                ? input
                : input instanceof URL
                    ? input.toString()
                    : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({ error: 'rate limited' }, 503);
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups/rate-limited-group/releases');
        assert.equal(res.statusCode, 502, 'a persistent MusicBrainz failure must not look like a successful empty result');
    } finally {
        await closeServer(server);
    }
});

test('GET group releases outlasts a busy spell at MusicBrainz', async () => {
    let calls = 0;
    globalThis.fetch = (async (input) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.pathname !== '/ws/2/release') return jsonResponse({ relations: [] });
        calls++;
        return calls <= 5
            ? jsonResponse({ error: 'The MusicBrainz web server is currently busy.' }, 503)
            : jsonResponse({ 'release-count': 1, releases: [{ id: 'worth-the-wait', title: 'Patience', media: [{ format: 'CD' }] }] });
    }) as typeof fetch;

    const { server, port } = await startTestServer();
    try {
        const res = await requestJson(port, '/api/search/groups/busy-group/releases');
        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.json.releases.map((r: { musicBrainzId: string }) => r.musicBrainzId), ['worth-the-wait']);
    } finally {
        await closeServer(server);
    }
});

// MusicBrainz sends fewer than asked for when the releases have many tracks.
test('GET group releases keeps going until it has every edition', async () => {
    const offsets: string[] = [];
    globalThis.fetch = (async (input) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.pathname !== '/ws/2/release') return jsonResponse({ relations: [] });
        const offset = Number(url.searchParams.get('offset') ?? 0);
        offsets.push(String(offset));
        const ids = ['one', 'two', 'three'].slice(offset, offset + 2);
        return jsonResponse({ 'release-count': 3, releases: ids.map((id) => ({ id, title: 'Box Set', media: [{ format: 'CD' }] })) });
    }) as typeof fetch;

    const { server, port } = await startTestServer();
    try {
        const res = await requestJson(port, '/api/search/groups/paged-group/releases');
        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.json.releases.map((r: { musicBrainzId: string }) => r.musicBrainzId), ['one', 'two', 'three']);
        assert.deepEqual(offsets, ['0', '2']);
    } finally {
        await closeServer(server);
    }
});

// Usually only one or two of an album's editions have these on MusicBrainz.
test('GET group releases finds where to listen from any edition, and remembers it', async () => {
    const asked: URL[] = [];
    globalThis.fetch = (async (input) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.pathname !== '/ws/2/release') return jsonResponse({ relations: [] });
        asked.push(url);
        const spotify = { type: 'free streaming', ended: false, url: { resource: 'https://open.spotify.com/album/0NvirtaDCaZU5PAW1O5FDE' } };
        const discogs = { type: 'discogs', ended: false, url: { resource: 'https://www.discogs.com/release/11097493' } };
        return jsonResponse({
            'release-count': 2,
            releases: [
                { id: 'humanz-lp', title: 'Humanz', media: [{ format: '12" Vinyl' }], relations: [discogs] },
                { id: 'humanz-digital', title: 'Humanz', media: [{ format: 'Digital Media' }], relations: [discogs, spotify] },
            ],
        });
    }) as typeof fetch;

    const { server, port } = await startTestServer();
    try {
        for (const _visit of ['first', 'second']) {
            const res = await requestJson(port, '/api/search/groups/humanz-group/releases');
            assert.equal(res.statusCode, 200);
            assert.deepEqual(res.json.listeningLinks, { spotify: 'https://open.spotify.com/album/0NvirtaDCaZU5PAW1O5FDE' });
        }
        assert.equal(asked.length, 1);
        assert.ok(asked[0]!.searchParams.get('inc')!.split(' ').includes('url-rels'));
    } finally {
        await closeServer(server);
    }
});

// --- Server-side release-group cache -----------------------------------
// getReleaseGroupReleases (the deliberate-expand endpoint) is the only path
// that ever fetches a release-group's release list from MusicBrainz — search
// itself stays lightweight (see the lazy-search tests further down). This
// verifies repeated expands of the same group are served from a shared,
// persistent server-side cache instead of re-fetching every time.

test('GET group releases only fetches from MusicBrainz once across repeated requests (server-side cache)', async () => {
    let releaseCallCount = 0;
    let discogsCallCount = 0;
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release') {
            releaseCallCount++;
            return jsonResponse({
                releases: [
                    {
                        id: 'cached-release-1',
                        title: 'Cached Album',
                        date: '2010-01-01',
                        media: [{ format: 'CD' }],
                        'artist-credit': [{ artist: { name: 'Cache Test Artist' } }],
                        'release-group': { id: 'cache-test-group', title: 'Cached Album', 'primary-type': 'Album' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            discogsCallCount++;
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const first = await requestJson(port, '/api/search/groups/cache-test-group/releases');
        assert.equal(first.statusCode, 200);
        assert.equal(first.json.releases.length, 1);

        const second = await requestJson(port, '/api/search/groups/cache-test-group/releases');
        assert.equal(second.statusCode, 200);
        // dateAdded is deliberately re-stamped fresh on every read (cached or
        // not) — see mapRelease — so compare everything else instead of a
        // full deepEqual.
        assert.equal(second.json.releases[0].musicBrainzId, first.json.releases[0].musicBrainzId);
        assert.equal(second.json.releases[0].format, first.json.releases[0].format);

        assert.equal(releaseCallCount, 1, 'second request should be served from the server-side cache, not refetch MusicBrainz');
        assert.equal(discogsCallCount, 1, 'discogs master lookup result should also be cached after the first request');
    } finally {
        await closeServer(server);
    }
});

// Search itself must stay "release-group only" — no per-candidate release or
// discogs lookups — so a page of 10 results is one fast MusicBrainz call, not
// up to 20 rate-limited ones. Only a deliberate expand (GET .../releases)
// should ever trigger a release-level fetch for a given group.
test('POST /api/search/groups never fetches release-level data — only a deliberate GET .../releases does', async () => {
    let releaseCallCount = 0;
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            return jsonResponse({
                count: 1,
                'release-groups': [
                    {
                        id: 'warm-test-group',
                        title: 'Warm Test Album',
                        'first-release-date': '2012-01-01',
                        'primary-type': 'Album',
                        'artist-credit': [{ artist: { name: 'Warm Test Artist' } }],
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release') {
            releaseCallCount++;
            return jsonResponse({
                releases: [
                    {
                        id: 'warm-release-1',
                        title: 'Warm Test Album',
                        media: [{ format: 'CD' }],
                        'artist-credit': [{ artist: { name: 'Warm Test Artist' } }],
                        'release-group': { id: 'warm-test-group', title: 'Warm Test Album' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const searchRes = await requestJson(port, '/api/search/groups', 'POST', {
            query: 'Warm Test Album',
            page: 1,
            pageSize: 5,
        });
        assert.equal(searchRes.statusCode, 200);
        assert.equal(releaseCallCount, 0, 'search should return lightweight candidates without fetching release data for any of them');
        assert.equal(Object.prototype.hasOwnProperty.call(searchRes.json.groups[0], 'availableFormats'), false);
        assert.equal(Object.prototype.hasOwnProperty.call(searchRes.json.groups[0], 'totalReleases'), false);
        assert.equal(Object.prototype.hasOwnProperty.call(searchRes.json.groups[0], 'discogsMasterUrl'), false);

        const releasesRes = await requestJson(port, '/api/search/groups/warm-test-group/releases');
        assert.equal(releasesRes.statusCode, 200);
        assert.equal(releasesRes.json.releases.length, 1);
        assert.equal(releaseCallCount, 1, 'expanding the group is the only thing that should trigger a release-data fetch');
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search asks MusicBrainz for media and defaults to vinyl-only filtering', async () => {
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string'
                ? input
                : input instanceof URL
                    ? input.toString()
                    : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release') {
            assert.equal(url.searchParams.get('inc'), 'media');
            return jsonResponse({
                releases: [
                    {
                        id: 'release-vinyl',
                        title: 'Rated R',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
                    },
                    {
                        id: 'release-cd',
                        title: 'Rated R',
                        media: [{ format: 'CD' }],
                        'artist-credit': [{ artist: { name: 'Rihanna' } }],
                    },
                ],
            });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search', 'POST', { query: 'Rated R' });
        assert.equal(res.statusCode, 200);
        assert.equal(Array.isArray(res.json), true);
        assert.equal(res.json.length, 1);
        assert.equal(res.json[0].musicBrainzId, 'release-vinyl');
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups queries the release-group endpoint directly with the exact Lucene query and type=album', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);
        if (url.pathname === '/ws/2/release-group') {
            // Nothing is filtered anymore, so a single matching candidate
            // (count: 1) never needs a follow-up fallback call — this is the
            // only call to /ws/2/release-group this test expects.
            capturedUrl = url;
            return jsonResponse({
                count: 1, 'release-groups': [
                    {
                        id: 'g1',
                        title: 'Rated R',
                        'first-release-date': '2000-01-01',
                        'primary-type': 'Album',
                        'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
                    },
                ]
            });
        }
        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'r1',
                        title: 'Rated R',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
                        'release-group': { id: 'g1', title: 'Rated R' },
                    },
                ],
            });
        }
        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }
        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        await requestJson(port, '/api/search/groups', 'POST', {
            query: 'Rated R',
            page: 1,
            pageSize: 5,
        });

        assert.ok(capturedUrl, 'expected a call to /ws/2/release-group');
        assert.equal(capturedUrl!.searchParams.get('type'), 'album');
        assert.equal(capturedUrl!.searchParams.get('limit'), '5');
        assert.equal(capturedUrl!.searchParams.get('offset'), '0');
        assert.equal(
            capturedUrl!.searchParams.get('query'),
            '(releasegroup:"Rated R" OR release:"Rated R" OR artist:"Rated R")',
        );
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups normalizes punctuation-heavy free-text input before building Lucene query', async () => {
    let capturedUrl: URL | undefined;

    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            capturedUrl = url;
            return jsonResponse({ count: 0, 'release-groups': [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            query: 'Queens of the Stone Age - Songs for the Deaf (2002)',
            page: 1,
            pageSize: 5,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/release-group');
        const builtQuery = capturedUrl!.searchParams.get('query') ?? '';
        assert.equal(builtQuery.includes('(2002)'), false);
        assert.equal(builtQuery.includes('Queens'), true);
        assert.equal(builtQuery.includes('Songs'), true);
        assert.equal(builtQuery.includes('Deaf'), true);
        assert.equal(builtQuery.includes('2002'), true);
        assert.equal(builtQuery.includes('Stone Age - Songs'), false);
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups returns every raw candidate from the batch, unfiltered, without fetching release-level data for any of them (real data)', async () => {
    let releaseGroupSearchCalls = 0;
    let releaseLookupCalls = 0;
    const baseFetch = mockReleaseGroupEndpoints();
    globalThis.fetch = (async (input, init) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const pathname = new URL(target).pathname;
        if (pathname === '/ws/2/release-group') releaseGroupSearchCalls += 1;
        if (pathname === '/ws/2/release') releaseLookupCalls += 1;
        return baseFetch(input, init);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            query: 'queens of the stone age',
            page: 1,
            pageSize: 5,
        });

        assert.equal(res.statusCode, 200);
        assert.equal(res.json.total, 96);
        assert.equal(res.json.isTotalExact, true);
        assert.equal(res.json.hasMore, true);
        // Exactly one raw batch is fetched — no retry rounds are needed
        // anymore since nothing gets filtered out and re-fetched to top up.
        assert.equal(releaseGroupSearchCalls, 1);
        assert.equal(releaseLookupCalls, 0, 'search should never fetch per-candidate release data — only a deliberate expand does');

        const byId = new Map(
            res.json.groups.map((g: { releaseGroupId: string }) => [g.releaseGroupId, g]),
        );
        assert.deepEqual([...byId.keys()], [
            '17ee0d7f-4a9d-317f-a0b0-8ca528a34b19', // Queens of the Stone Age
            '351ed669-d97b-4b2e-80c2-e9c504992c13', // Kyuss / Queens of the Stone Age
            '95335849-2536-344f-acb6-0424c7d56411', // Queens of the Stone Age / Beaver
            '1893cf55-0a80-4465-890b-6da7db246f0e', // Uncovered Queens of the Stone Age
            'd6657084-d471-3b6a-9b6d-17621da96cdb', // Lullaby Renditions of Queens of the Stone Age
        ]);

        // No availableFormats/totalReleases/discogsMasterUrl on list items
        // anymore — that data only exists once a group is deliberately
        // expanded (see GET .../releases tests above).
        const qotsa = byId.get('17ee0d7f-4a9d-317f-a0b0-8ca528a34b19') as Record<string, unknown>;
        assert.equal(Object.prototype.hasOwnProperty.call(qotsa, 'availableFormats'), false);
        assert.equal(Object.prototype.hasOwnProperty.call(qotsa, 'totalReleases'), false);
        assert.equal(Object.prototype.hasOwnProperty.call(qotsa, 'discogsMasterUrl'), false);
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups surfaces MusicBrainz\'s primary-type (Album/Single/EP) so same-titled groups can be told apart (real data)', async () => {
    // Real report: searching "Will of the People" returns two separate
    // MusicBrainz release-groups both by Muse with the identical title — one
    // is a Single (a pre-release teaser, digital-only) and one is the actual
    // Album (with vinyl/CD editions). Our own type=album query param doesn't
    // reliably filter these apart (confirmed directly against the live API:
    // it still returns Single- and EP-type groups), so the UI needs the raw
    // primary-type surfaced to distinguish them instead of silently treating
    // every result as if it were the same kind of thing.
    globalThis.fetch = mockReleaseGroupEndpoints();

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            query: 'queens of the stone age',
            page: 1,
            pageSize: 5,
        });

        assert.equal(res.statusCode, 200);
        const byId = new Map(
            res.json.groups.map((g: { releaseGroupId: string }) => [g.releaseGroupId, g]),
        );

        assert.equal(
            (byId.get('17ee0d7f-4a9d-317f-a0b0-8ca528a34b19') as { primaryType?: string }).primaryType,
            'Album',
        );
        assert.equal(
            (byId.get('351ed669-d97b-4b2e-80c2-e9c504992c13') as { primaryType?: string }).primaryType,
            'EP',
        );
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups switches to the fallback query at the correct disjoint offset once the exact query is exhausted', async () => {
    const requestedOffsets: number[] = [];
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            const query = url.searchParams.get('query') ?? '';
            const offset = Number(url.searchParams.get('offset'));
            const isExactQuery = query.includes('"tiny rare album"');
            requestedOffsets.push(offset);

            if (isExactQuery) {
                // The exact phrase only ever matches 3 release-groups, total.
                if (offset >= 3) return jsonResponse({ count: 3, offset, 'release-groups': [] });
                return jsonResponse({
                    count: 3,
                    offset,
                    'release-groups': [
                        { id: `exact-${offset}`, title: 'Tiny Rare Album', 'artist-credit': [{ artist: { name: 'X' } }] },
                    ],
                });
            }

            // Fallback (term-AND) query has plenty of results.
            return jsonResponse({
                count: 50,
                offset,
                'release-groups': [
                    { id: `fallback-${offset}`, title: 'Tiny Rare Album (Fallback)', 'artist-credit': [{ artist: { name: 'X' } }] },
                ],
            });
        }

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'r1',
                        title: 'Tiny Rare Album',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'X' } }],
                        'release-group': { id: 'ignored' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        // Page 2 at pageSize 5 requests offset 5, which is already past the
        // exact query's total of 3 — the fallback query should be queried at
        // offset (5 - 3) = 2, not offset 5.
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            query: 'tiny rare album',
            page: 2,
            pageSize: 5,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(
            requestedOffsets.includes(2),
            `expected a fallback request at offset 2, got offsets: ${requestedOffsets.join(', ')}`,
        );
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups returns Laminated Denim even though MusicBrainz has no vinyl/CD release for it — candidates are never format-filtered (real data)', async () => {
    let releaseLookupCalls = 0;
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            const query = url.searchParams.get('query') ?? '';
            const isExactQuery = query.includes('"Laminated Denim"');
            return jsonResponse(isExactQuery ? laminatedDenimExact : laminatedDenimFallback);
        }

        if (url.pathname === '/ws/2/release') {
            releaseLookupCalls += 1;
            return jsonResponse(laminatedDenimReleases);
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            query: 'Laminated Denim',
            page: 1,
            pageSize: 5,
        });

        assert.equal(res.statusCode, 200);
        assert.equal(res.json.total, 1);
        assert.equal(res.json.isTotalExact, true);
        assert.equal(res.json.hasMore, false);
        assert.equal(res.json.groups.length, 1);
        assert.equal(res.json.groups[0].releaseGroupId, '5e2fb12b-ab85-4fe7-be3c-48687f104502');
        assert.equal(releaseLookupCalls, 0, 'a digital-only release-group must still surface in the list without any release-level fetch');
    } finally {
        await closeServer(server);
    }
});

test('searchReleasesByText filters to vinyl formats only, matching POST / behaviour', async () => {
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string'
                ? input
                : input instanceof URL
                    ? input.toString()
                    : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'release-vinyl',
                        title: 'Rated R',
                        date: '2000-06-06',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
                        'release-group': { id: 'group-1', title: 'Rated R', 'primary-type': 'Album' },
                    },
                    {
                        id: 'release-cd',
                        title: 'Rated R',
                        date: '2000-06-06',
                        media: [{ format: 'CD' }],
                        'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
                        'release-group': { id: 'group-1', title: 'Rated R', 'primary-type': 'Album' },
                    },
                ],
            });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const results = await searchReleasesByText('Rated R', 'sleevesnap-test', 15);

    assert.equal(results.length, 1);
    assert.equal(results[0]?.musicBrainzId, 'release-vinyl');
});

test('POST /api/search/groups accepts indexed intent payload and builds a fielded query without a plain query string', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            capturedUrl = url;
            return jsonResponse({
                count: 1,
                'release-groups': [
                    {
                        id: 'g-intent-1',
                        title: 'Songs for the Deaf',
                        'first-release-date': '2002-08-27',
                        'primary-type': 'Album',
                        'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'r-intent-1',
                        title: 'Songs for the Deaf',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'Queens of the Stone Age' } }],
                        'release-group': { id: 'g-intent-1', title: 'Songs for the Deaf' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            mode: 'indexed',
            intent: {
                artist: 'Queens of the Stone Age',
                title: 'Songs for the Deaf',
                year: '2002',
                label: 'Interscope',
            },
            page: 1,
            pageSize: 5,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/release-group');
        const builtQuery = capturedUrl!.searchParams.get('query') ?? '';
        assert.ok(builtQuery.includes('artist:"Queens of the Stone Age"'));
        assert.ok(builtQuery.includes('releasegroup:"Songs for the Deaf"'));
        assert.ok(builtQuery.includes('firstreleasedate:2002'));
        // Real MusicBrainz probes showed strict AND label terms can
        // over-constrain indexed queries to zero results.
        assert.equal(builtQuery.includes('Interscope'), false);
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups supports artist-only indexed intent payload for direct artist searches', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            capturedUrl = url;
            return jsonResponse({
                count: 1,
                'release-groups': [
                    {
                        id: 'g-artist-1',
                        title: 'Only by the Night',
                        'first-release-date': '2008-09-19',
                        'primary-type': 'Album',
                        'artist-credit': [{ artist: { name: 'Kings of Leon' } }],
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'r-artist-1',
                        title: 'Only by the Night',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'Kings of Leon' } }],
                        'release-group': { id: 'g-artist-1', title: 'Only by the Night' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            mode: 'indexed',
            intent: {
                artist: 'Kings of Leon',
            },
            page: 1,
            pageSize: 5,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/release-group');
        const builtQuery = capturedUrl!.searchParams.get('query') ?? '';
        assert.ok(builtQuery.includes('artist:"Kings of Leon"'));
        assert.equal(builtQuery.includes('releasegroup:'), false);
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups supports label-only indexed intent payload for direct label searches', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target =
            typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            capturedUrl = url;
            return jsonResponse({
                count: 1,
                'release-groups': [
                    {
                        id: 'g-label-1',
                        title: 'Random Access Memories',
                        'first-release-date': '2013-05-17',
                        'primary-type': 'Album',
                        'artist-credit': [{ artist: { name: 'Daft Punk' } }],
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'r-label-1',
                        title: 'Random Access Memories',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'Daft Punk' } }],
                        'release-group': { id: 'g-label-1', title: 'Random Access Memories' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            mode: 'indexed',
            intent: {
                label: 'Columbia',
            },
            page: 1,
            pageSize: 5,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/release-group');
        const builtQuery = capturedUrl!.searchParams.get('query') ?? '';
        assert.ok(builtQuery.includes('label:"Columbia"'));
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/artists returns mapped artist entities with paging metadata', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/artist') {
            capturedUrl = url;
            return jsonResponse({
                count: 12,
                artists: [
                    {
                        id: 'artist-queen',
                        name: 'Queen',
                        disambiguation: 'UK rock band',
                        country: 'GB',
                        area: { name: 'United Kingdom' },
                        'begin-area': { name: 'London' },
                        'sort-name': 'Queen',
                        type: 'Group',
                        score: '100',
                        'life-span': {
                            begin: '1970-01',
                            ended: false,
                        },
                    },
                ],
            });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/artists', 'POST', {
            query: 'Queen',
            page: 2,
            pageSize: 10,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/artist');
        assert.equal(capturedUrl!.searchParams.get('query'), 'Queen');
        assert.equal(capturedUrl!.searchParams.get('limit'), '10');
        assert.equal(capturedUrl!.searchParams.get('offset'), '10');

        assert.equal(res.json.query, 'Queen');
        assert.equal(res.json.page, 2);
        assert.equal(res.json.pageSize, 10);
        assert.equal(res.json.total, 12);
        assert.equal(res.json.hasMore, true);
        assert.equal(res.json.entities.length, 1);
        assert.equal(res.json.entities[0].id, 'artist-queen');
        assert.equal(res.json.entities[0].name, 'Queen');
        assert.equal(res.json.entities[0].disambiguation, 'UK rock band');
        assert.equal(res.json.entities[0].country, 'GB');
        assert.equal(res.json.entities[0].area, 'United Kingdom');
        assert.equal(res.json.entities[0].beginArea, 'London');
        assert.equal(res.json.entities[0].lifeSpanBegin, '1970-01');
        assert.equal(res.json.entities[0].lifeSpanEnded, false);
        assert.equal(res.json.entities[0].score, 100);
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/labels returns mapped label entities with paging metadata', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/label') {
            capturedUrl = url;
            return jsonResponse({
                count: 31,
                labels: [
                    {
                        id: 'label-emi',
                        name: 'EMI',
                        disambiguation: 'UK imprint',
                        country: 'GB',
                        area: { name: 'United Kingdom' },
                        'sort-name': 'EMI',
                        type: 'Original Production',
                        'label-code': 123,
                        score: 88,
                    },
                ],
            });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/labels', 'POST', {
            query: 'EMI',
            page: 1,
            pageSize: 10,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/label');
        assert.equal(capturedUrl!.searchParams.get('query'), 'EMI');
        assert.equal(capturedUrl!.searchParams.get('limit'), '10');
        assert.equal(capturedUrl!.searchParams.get('offset'), '0');

        assert.equal(res.json.query, 'EMI');
        assert.equal(res.json.page, 1);
        assert.equal(res.json.pageSize, 10);
        assert.equal(res.json.total, 31);
        assert.equal(res.json.hasMore, true);
        assert.equal(res.json.entities.length, 1);
        assert.equal(res.json.entities[0].id, 'label-emi');
        assert.equal(res.json.entities[0].name, 'EMI');
        assert.equal(res.json.entities[0].disambiguation, 'UK imprint');
        assert.equal(res.json.entities[0].labelCode, '123');
        assert.equal(res.json.entities[0].score, 88);
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups prefers artistId as arid clause for exact artist selection', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            capturedUrl = url;
            return jsonResponse({
                count: 1,
                'release-groups': [
                    {
                        id: 'g-arid-1',
                        title: 'A Night at the Opera',
                        'artist-credit': [{ artist: { name: 'Queen' } }],
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'r-arid-1',
                        title: 'A Night at the Opera',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'Queen' } }],
                        'release-group': { id: 'g-arid-1', title: 'A Night at the Opera' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            mode: 'indexed',
            intent: {
                artistId: '0383dadf-2a4e-4d10-a46a-e9e041da8eb3',
                artist: 'Queen',
            },
            page: 1,
            pageSize: 10,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/release-group');
        const builtQuery = capturedUrl!.searchParams.get('query') ?? '';
        assert.match(
            builtQuery,
            /arid:0383dadf\\?-2a4e\\?-4d10\\?-a46a\\?-e9e041da8eb3/,
            `expected arid clause in query, got: ${builtQuery}`,
        );
        assert.equal(builtQuery.includes('artist:"Queen"'), false);
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups uses labelId as laid clause for exact label selection', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            capturedUrl = url;
            return jsonResponse({
                count: 1,
                'release-groups': [
                    {
                        id: 'g-laid-1',
                        title: 'Some Album',
                        'artist-credit': [{ artist: { name: 'Some Artist' } }],
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'r-laid-1',
                        title: 'Some Album',
                        media: [{ format: 'CD' }],
                        'artist-credit': [{ artist: { name: 'Some Artist' } }],
                        'release-group': { id: 'g-laid-1', title: 'Some Album' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            mode: 'indexed',
            intent: {
                labelId: 'c029628b-6633-439e-bcee-ed02e8a338f7',
                label: 'EMI',
            },
            page: 1,
            pageSize: 10,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/release-group');
        const builtQuery = capturedUrl!.searchParams.get('query') ?? '';
        assert.match(
            builtQuery,
            /laid:c029628b\\?-6633\\?-439e\\?-bcee\\?-ed02e8a338f7/,
            `expected laid clause in query, got: ${builtQuery}`,
        );
        assert.equal(builtQuery.includes('label:"EMI"'), false);
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups supports indexed primaryTypes include clauses', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            capturedUrl = url;
            return jsonResponse({
                count: 1,
                'release-groups': [
                    {
                        id: 'g-type-include-1',
                        title: 'Test Album',
                        'artist-credit': [{ artist: { name: 'Test Artist' } }],
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'r-type-include-1',
                        title: 'Test Album',
                        media: [{ format: '12" Vinyl' }],
                        'artist-credit': [{ artist: { name: 'Test Artist' } }],
                        'release-group': { id: 'g-type-include-1', title: 'Test Album' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            mode: 'indexed',
            intent: {
                artistId: '0383dadf-2a4e-4d10-a46a-e9e041da8eb3',
                primaryTypes: ['album', 'ep'],
            },
            page: 1,
            pageSize: 10,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/release-group');
        const builtQuery = capturedUrl!.searchParams.get('query') ?? '';
        assert.ok(
            builtQuery.includes('arid:0383dadf\\-2a4e\\-4d10\\-a46a\\-e9e041da8eb3'),
            `expected arid clause in query, got: ${builtQuery}`,
        );
        assert.ok(builtQuery.includes('(primarytype:album OR primarytype:ep)'));
    } finally {
        await closeServer(server);
    }
});

test('POST /api/search/groups supports indexed excludePrimaryTypes clauses', async () => {
    let capturedUrl: URL | undefined;
    globalThis.fetch = (async (input) => {
        const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const url = new URL(target);

        if (url.pathname === '/ws/2/release-group') {
            capturedUrl = url;
            return jsonResponse({
                count: 1,
                'release-groups': [
                    {
                        id: 'g-type-exclude-1',
                        title: 'Test Other Type',
                        'artist-credit': [{ artist: { name: 'Test Artist' } }],
                    },
                ],
            });
        }

        if (url.pathname === '/ws/2/release') {
            return jsonResponse({
                releases: [
                    {
                        id: 'r-type-exclude-1',
                        title: 'Test Other Type',
                        media: [{ format: 'CD' }],
                        'artist-credit': [{ artist: { name: 'Test Artist' } }],
                        'release-group': { id: 'g-type-exclude-1', title: 'Test Other Type' },
                    },
                ],
            });
        }

        if (url.pathname.startsWith('/ws/2/release-group/')) {
            return jsonResponse({ relations: [] });
        }

        return jsonResponse({ error: 'not found' }, 404);
    }) as typeof fetch;

    const { server, port } = await startTestServer();

    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', {
            mode: 'indexed',
            intent: {
                artistId: '0383dadf-2a4e-4d10-a46a-e9e041da8eb3',
                excludePrimaryTypes: ['album', 'single', 'ep'],
            },
            page: 1,
            pageSize: 10,
        });

        assert.equal(res.statusCode, 200);
        assert.ok(capturedUrl, 'expected a call to /ws/2/release-group');
        const builtQuery = capturedUrl!.searchParams.get('query') ?? '';
        assert.ok(builtQuery.includes('NOT primarytype:album'));
        assert.ok(builtQuery.includes('NOT primarytype:single'));
        assert.ok(builtQuery.includes('NOT primarytype:ep'));
    } finally {
        await closeServer(server);
    }
});

// ── Searching for a photographed sleeve (loosen: true) ───────────────────────

const GTA_VI = {
    id: 'gta-vi',
    title: 'Grand Theft Auto VI: The Album',
    'first-release-date': '2026-11-20',
    'primary-type': 'Album',
    'artist-credit': [{ artist: { name: 'Various Artists' } }],
};

function album(id: string, title: string, artist: string, date = '2000') {
    return { id, title, 'first-release-date': date, 'primary-type': 'Album', 'artist-credit': [{ artist: { name: artist } }] };
}

/** Runs one search, answering each MusicBrainz request in turn, and returns what was asked and answered. */
async function searchSleeve(intent: Record<string, string>, answers: unknown[][], extra: Record<string, unknown> = { loosen: true }) {
    const asked: string[] = [];
    globalThis.fetch = (async (input) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        asked.push(url.searchParams.get('query') ?? '');
        const groups = answers[asked.length - 1] ?? [];
        return jsonResponse({ count: groups.length, 'release-groups': groups });
    }) as typeof fetch;
    const { server, port } = await startTestServer();
    try {
        const res = await requestJson(port, '/api/search/groups', 'POST', { mode: 'indexed', intent, page: 1, pageSize: 5, ...extra });
        assert.equal(res.statusCode, 200);
        return { asked, json: res.json, ids: res.json.groups.map((g: { releaseGroupId: string }) => g.releaseGroupId) as string[] };
    } finally {
        await closeServer(server);
    }
}

/** What an album must match, with the parts that only affect the order taken out. */
const required = (query: string) => query.split(' OR ((')[0];

test('a sleeve search ranks by year instead of requiring it', async () => {
    const { asked, ids, json } = await searchSleeve({ title: 'Rated R', artist: 'Queens of the Stone Age', year: '2010' }, [[album('r', 'Rated R', 'Queens of the Stone Age')]]);
    assert.deepEqual(ids, ['r']);
    assert.equal(asked.length, 1, 'a match needs no second search');
    assert.equal(json.isLoose, false);
    assert.match(asked[0], /firstreleasedate:2010/);
    assert.doesNotMatch(required(asked[0]), /firstreleasedate/);
    assert.match(required(asked[0]), /artist:"Queens of the Stone Age"/);
});

test('a sleeve search never requires a placeholder artist', async () => {
    for (const artist of ['Various Artists', 'various', 'V/A', 'VA', 'Original Soundtrack', 'Unknown Artist']) {
        // They all ask the same thing, so the first answer would do for the rest.
        db.exec('DELETE FROM musicbrainz_responses');
        const { asked } = await searchSleeve({ title: 'Grand Theft Auto VI: The Album', artist }, [[GTA_VI]]);
        assert.doesNotMatch(required(asked[0]), /artist/, artist);
    }
});

test('correcting only V to VI finds the album, with the wrong year still in place', async () => {
    const { ids, asked, json } = await searchSleeve(
        { title: 'Grand Theft Auto VI: The Album', artist: 'Various Artists', year: '2013' },
        [[GTA_VI]],
    );
    assert.deepEqual(ids, ['gta-vi']);
    assert.equal(json.isLoose, false);
    assert.doesNotMatch(required(asked[0]), /2013|Various/);
});

test('a wrong title finds similar ones with a single second search, closest first', async () => {
    const { asked, ids, json } = await searchSleeve({ title: 'Grand Theft Auto V: The Album', artist: 'Various Artists', year: '2013' }, [
        [],
        [album('auto', 'Auto', 'Someone'), album('theft', 'Theft of the Album Covers', 'Someone'), GTA_VI],
    ]);
    assert.equal(asked.length, 2);
    assert.equal(json.isLoose, true);
    assert.equal(ids[0], 'gta-vi');
    assert.equal(ids.includes('auto'), false, 'one shared word out of five is not similar');
});

test("the AI's wrong year doesn't put the wrong album first", async () => {
    const { ids } = await searchSleeve({ title: 'Grand Theft Auto V: The Album', artist: 'Various Artists', year: '2013' }, [
        [],
        [album('music-of-v', 'The Music of Grand Theft Auto V', 'Various Artists', '2013-09-24'), GTA_VI],
    ]);
    assert.deepEqual(ids, ['gta-vi', 'music-of-v'], 'a title that starts the same way is the closer one');
});

test('a compilation is not buried under albums by single artists', async () => {
    // MusicBrainz really does list one "Grand Theft Auto V" for each of the game's radio hosts.
    const hosts = ['Flying Lotus', 'Keith Morris', 'DJ Pooh', 'Big Boy', 'Kenny Loggins', 'George Lewis Jr.', 'Host 7', 'Host 8', 'Host 9', 'Host 10', 'Host 11'];
    const { ids } = await searchSleeve({ title: 'Grand Theft Auto V: The Album', artist: 'Various Artists', year: '2013' }, [
        [],
        [...hosts.map((host, i) => album(`host-${i}`, 'Grand Theft Auto V', host, '2013')), album('unrelated', 'Now 45', 'Various Artists'), GTA_VI],
    ]);
    assert.equal(ids[0], 'gta-vi');
    assert.equal(ids.includes('unrelated'), false, 'sharing "Various Artists" alone makes nothing similar');
});

test('a sleeve search gives up after two requests', async () => {
    const { asked, ids, json } = await searchSleeve({ title: 'Nothing Like This', artist: 'Nobody' }, []);
    assert.equal(asked.length, 2);
    assert.deepEqual(ids, []);
    assert.equal(json.isLoose, true);
});

test('a misread artist or a misread title still finds the album', async () => {
    const wrongArtist = await searchSleeve({ title: 'Rated R', artist: 'Kings of the Iron Era' }, [[], [album('r', 'Rated R', 'Queens of the Stone Age')]]);
    assert.deepEqual(wrongArtist.ids, ['r']);
    const wrongTitle = await searchSleeve({ title: 'Feel Good Hits', artist: 'Queens of the Stone Age' }, [
        [],
        [album('x', 'Unrelated', 'Someone Else'), album('r', 'Rated R', 'Queens of the Stone Age')],
    ]);
    assert.deepEqual(wrongTitle.ids, ['r'], "the same artist's albums are worth showing");
});

test("the right artist's nearly right title beats a stranger's exact one", async () => {
    const { ids } = await searchSleeve({ title: 'Rated X', artist: 'Queens of the Stone Age' }, [
        [],
        [album('stranger', 'Rated X', 'Miles Davis'), album('r', 'Rated R', 'Queens of the Stone Age')],
    ]);
    assert.deepEqual(ids, ['r', 'stranger']);
});

test('words that mean something in a search query are only words in a title', async () => {
    const { asked } = await searchSleeve({ title: 'Love OR Money NOT Both', artist: 'X' }, []);
    assert.doesNotMatch(asked[1], / (OR|AND) (OR|NOT|AND) /);
});

test('without loosen, a structured search stays exact', async () => {
    const { asked, ids } = await searchSleeve({ title: 'Grand Theft Auto V', artist: 'Various Artists', year: '2013' }, [[], [GTA_VI]], {});
    assert.equal(asked.length, 1);
    assert.deepEqual(ids, []);
    assert.match(asked[0], /AND firstreleasedate:2013$/);
});

test('POST /api/search/groups in quick mode ranks one big batch by how many editions there are', async () => {
    const asked: URL[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        asked.push(url);
        return jsonResponse({
            count: 57,
            'release-groups': [
                { id: 'byul', title: 'Dark Side of the Moon', score: 100, count: 4, 'artist-credit': [{ artist: { name: 'Moon Byul' } }] },
                { id: 'floyd', title: 'The Dark Side of the Moon', score: 63, count: 155, 'artist-credit': [{ artist: { name: 'Pink Floyd' } }] },
            ],
        });
    }) as typeof fetch;
    const { server, port } = await startTestServer();
    try {
        const { statusCode, json } = await requestJson(port, '/api/search/groups', 'POST', { query: 'dark side of the moon', mode: 'quick', pageSize: 1 });
        assert.equal(statusCode, 200);
        assert.deepEqual((json as { groups: Array<{ artist: string }> }).groups.map(({ artist }) => artist), ['Pink Floyd']);
        assert.equal(asked.length, 1);
        assert.equal(asked[0]!.searchParams.get('limit'), '100');
    } finally {
        await closeServer(server);
    }
});

test('what one person looked up is ready for everyone else, without asking MusicBrainz again', async () => {
    let asked = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
        asked += 1;
        const { pathname } = new URL(input instanceof Request ? input.url : String(input));
        if (pathname === '/ws/2/artist') return jsonResponse({ count: 1, artists: [{ id: 'floyd', name: 'Pink Floyd' }] });
        const groups = [{ id: 'animals', title: 'Animals', 'primary-type': 'Album', 'artist-credit': [{ artist: { name: 'Pink Floyd' } }] }];
        return jsonResponse({ count: 1, 'release-group-count': 1, 'release-groups': groups });
    }) as typeof fetch;
    const { server, port } = await startTestServer();
    try {
        const artistPage = { mode: 'indexed', intent: { artistId: 'floyd', artist: 'Pink Floyd', discographyBrowse: true, primaryTypes: ['album'] } };
        for (const [path, body] of [
            ['/api/search/groups', artistPage],
            ['/api/search/groups', { query: 'pink floyd', mode: 'quick' }],
            ['/api/search/artists', { query: 'pink floyd' }],
        ] as const) {
            asked = 0;
            const first = await requestJson(port, path, 'POST', body);
            assert.equal(first.statusCode, 200);
            assert.equal(asked, 1, `${path} is looked up once`);
            assert.deepEqual((await requestJson(port, path, 'POST', body)).json, first.json);
            assert.equal(asked, 1, `${path} isn't looked up again`);
        }
    } finally {
        await closeServer(server);
    }
});

test("only what's used of a search is kept, as artists' aliases and editions make it twenty times bigger", async () => {
    globalThis.fetch = (async () =>
        jsonResponse({
            count: 1,
            'release-groups': [
                {
                    id: 'animals',
                    title: 'Animals',
                    'artist-credit': [{ name: 'Pink Floyd', artist: { name: 'Pink Floyd', aliases: [{ name: 'The Floyd' }] } }],
                    releases: [{ id: 'first-pressing' }],
                },
            ],
        })) as typeof fetch;
    const { server, port } = await startTestServer();
    try {
        const { json } = await requestJson(port, '/api/search/groups', 'POST', { query: 'animals', mode: 'quick' });
        assert.equal((json as { groups: Array<{ artist: string }> }).groups[0]?.artist, 'Pink Floyd');
        const { body } = db.prepare('SELECT body FROM musicbrainz_responses').get() as { body: Buffer };
        const kept = gunzipSync(body).toString();
        assert.match(kept, /Pink Floyd/);
        assert.doesNotMatch(kept, /The Floyd|first-pressing/);
    } finally {
        await closeServer(server);
    }
});
