import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CaptureTray, OwnedArtists, SearchGroupReleases, SearchResultPage, SimilarArtistAlbums, VinylRecord } from '../../types';
import { createDemoBackend, type DemoAlbumFile, type DemoCatalog, type DemoState } from './backend';

const group = (releaseGroupId: string, artistId: string, artist: string, title: string, firstReleaseDate: string, primaryType = 'Album') =>
  ({ releaseGroupId, artistId, artist, title, firstReleaseDate, primaryType });

const catalog: DemoCatalog = {
  artists: [{ id: 'floyd', name: 'Pink Floyd' }, { id: 'queen', name: 'Queen' }],
  groups: [
    group('moon', 'floyd', 'Pink Floyd', 'The Dark Side of the Moon', '1973-03-24'),
    group('wall', 'floyd', 'Pink Floyd', 'The Wall', '1979-11-30'),
    group('money', 'floyd', 'Pink Floyd', 'Money', '1973-05-07', 'Single'),
    group('opera', 'queen', 'Queen', 'A Night at the Opera', '1975-11-21'),
  ],
  labels: [{ id: 'harvest', name: 'Harvest', groupIds: ['moon'] }],
  similar: { floyd: [{ id: 'queen', name: 'Queen' }] },
  bestKnown: { queen: ['opera'] },
  listeningLinks: { floyd: { spotify: 'https://open.spotify.com/artist/floyd' } },
  collection: [
    { releaseId: 'moon-lp', groupId: 'moon', albumYear: '1973', genres: ['progressive rock'], dateAdded: 1_000 },
    { releaseId: 'opera-lp', groupId: 'opera', albumYear: '1975', genres: ['rock'], dateAdded: 2_000 },
  ],
};
const albumFile = (id: string): DemoAlbumFile => ({
  availableFormats: ['12" Vinyl', 'CD'],
  releases: [
    { id: `${id}-lp`, date: '1973-03-24', format: '12" Vinyl', country: 'GB' },
    { id: `${id}-cd`, date: '1994', format: 'CD', country: 'US', status: 'Bootleg' },
  ],
  listeningLinks: { spotify: `https://open.spotify.com/album/${id}` },
  songs: [{ number: '1', disc: 1, title: 'Any edition' }],
  details: { [`${id}-lp`]: { songs: [{ number: 'A1', disc: 1, title: 'This edition' }], label: 'Harvest' } },
});

function demo(saved: DemoState | null = null) {
  const store = { state: saved };
  let ids = 0;
  const handle = createDemoBackend({
    loadCatalog: async () => catalog,
    loadAlbum: async (id) => albumFile(id),
    // Photos of a sleeve differ from its artwork by a few bits.
    hashPhoto: async (photo) => (photo.includes('moon') ? 'ff00ff00ff00ff00' : photo.includes('opera') ? '00000000ffffffff' : 'aaaa5555aaaa5555'),
    readState: () => store.state,
    saveState: (state) => (store.state = structuredClone(state)),
    newId: () => `new-${++ids}`,
    now: () => 9_000,
  });
  const call = async <T>(method: string, url: string, body?: unknown, expected = 200) => {
    const res = await handle(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    assert.equal(res.status, expected, `${method} ${url}`);
    return { body: (await res.json()) as T };
  };
  const collection = async () => (await call<VinylRecord[]>('GET', '/api/collection')).body;
  const search = async (intent: object, extra: object = {}) =>
    (await call<SearchResultPage>('POST', '/api/search/groups', { mode: 'indexed', intent, page: 1, pageSize: 10, ...extra })).body;
  return { call, collection, search, store };
}
const titles = ({ groups }: SearchResultPage) => groups.map(({ title }) => title);

test('it starts with the demo collection, newest first, using artwork we serve', async () => {
  const records = await demo().collection();
  assert.deepEqual(records.map(({ title }) => title), ['A Night at the Opera', 'The Dark Side of the Moon']);
  const [, moon] = records;
  assert.equal(moon.musicBrainzId, 'moon-lp');
  assert.equal(moon.releaseGroupId, 'moon');
  assert.equal(moon.albumYear, '1973');
  assert.equal(moon.format, '12" Vinyl');
  assert.deepEqual(moon.genres, ['progressive rock']);
  assert.equal(moon.coverUrl, '/demo-data/art/moon.jpg');
});

test('changes last until the visitor leaves', async () => {
  const first = demo();
  const [opera] = await first.collection();
  await first.call('PATCH', `/api/collection/${opera.id}/date-added`, { dateAdded: 5 });
  await first.call('PATCH', `/api/collection/${opera.id}/vinyl`, { vinyl: { kind: 'solid', main: '#ff0000', second: '#ffffff' } });
  await first.call('PUT', '/api/settings', { cardSize: 'L' });

  const again = demo(first.store.state);
  const changed = (await again.collection()).at(-1)!;
  assert.equal(changed.title, 'A Night at the Opera');
  assert.equal(changed.dateAdded, 5);
  assert.equal(changed.vinyl?.main, '#ff0000');
  assert.equal((await again.call<{ cardSize: string }>('GET', '/api/settings')).body.cardSize, 'L');
});

test('records can be removed, and an exported collection put back', async () => {
  const { call, collection } = demo();
  const exported = await collection();
  await call('DELETE', `/api/collection/${exported[0].id}`);
  assert.equal((await collection()).length, 1);
  assert.deepEqual((await call('POST', '/api/collection/import', { records: exported })).body, { added: 1, duplicates: 1 });
  await call('DELETE', '/api/collection');
  assert.deepEqual(await collection(), []);
});

test('saving an album adds, swaps and drops editions', async () => {
  const { call, collection } = demo();
  const { releases } = (await call<SearchGroupReleases>('GET', '/api/search/groups/wall/releases')).body;
  assert.equal(releases[1].releaseStatus, 'Bootleg');
  const save = async (editions: unknown[]) =>
    (await call<{ records: VinylRecord[] }>('PUT', '/api/collection/albums/wall', { artist: 'Pink Floyd', title: 'The Wall', editions })).body.records;

  const [first] = await save([releases[0]]);
  assert.equal(first.dateAdded, 9_000);
  assert.equal(first.releaseGroupId, 'wall');
  const [swapped] = await save([releases[1]]);
  assert.equal(swapped.id, first.id, 'the same record becomes the other edition');
  assert.equal(swapped.format, 'CD');
  assert.equal((await save(releases)).length, 2);
  assert.equal((await collection()).filter((record) => record.releaseGroupId === 'wall').length, 2);
  assert.equal((await save([releases[0]])).length, 1);
});

test('an album can be added with its vinyl already set', async () => {
  const { call } = demo();
  const vinyl = { kind: 'marble', main: '#d7263d', second: '#ffffff' };
  const { releases } = (await call<SearchGroupReleases>('GET', '/api/search/groups/wall/releases')).body;
  const save = async (editions: unknown[], look?: unknown) =>
    (await call<{ records: VinylRecord[] }>('PUT', '/api/collection/albums/wall', { artist: 'Pink Floyd', title: 'The Wall', editions, vinyl: look })).body.records;
  assert.deepEqual((await save([], vinyl))[0].vinyl, vinyl);
  assert.deepEqual((await save([releases[0]]))[0].vinyl, vinyl, 'choosing the edition keeps it');
  assert.deepEqual((await save(releases, null)).map((record) => record.vinyl), [vinyl, undefined]);
  const unmatched = await call<{ record: VinylRecord }>('POST', '/api/collection/unmatched', { artist: 'A', title: 'B', vinyl });
  assert.deepEqual(unmatched.body.record.vinyl, vinyl);
});

test('an album can be saved before its edition is chosen', async () => {
  const { call } = demo();
  const { body } = await call<{ records: VinylRecord[] }>('PUT', '/api/collection/albums/wall', {
    artist: 'Pink Floyd', title: 'The Wall', editions: [], releaseDate: '1979-11-30',
  });
  assert.equal(body.records[0].year, '1979');
  assert.equal(body.records[0].coverUrl, '/demo-data/art/wall.jpg');
});

test('a scanned album gets the cover that was chosen for it', async () => {
  const coverAfter = async (extra: object) => {
    const album = { artist: 'Pink Floyd', title: 'The Wall', editions: [], photo: 'abc', ...extra };
    const { body } = await demo().call<{ records: VinylRecord[] }>('PUT', '/api/collection/albums/wall', album);
    return [body.records[0].coverSource, body.records[0].coverUrl];
  };
  assert.deepEqual(await coverAfter({ coverSource: 'user' }), ['user', 'data:image/jpeg;base64,abc']);
  assert.deepEqual(await coverAfter({ coverSource: 'musicbrainz' }), ['musicbrainz', '/demo-data/art/wall.jpg']);
});

test('your own cover photo can be set and undone', async () => {
  const { call, collection } = demo();
  const [{ id }] = await collection();
  const own = (await call<{ record: VinylRecord }>('PATCH', `/api/collection/${id}/cover`, { photo: 'abc' })).body.record;
  assert.equal(own.coverSource, 'user');
  assert.equal(own.coverUrl, 'data:image/jpeg;base64,abc');
  const back = (await call<{ record: VinylRecord }>('PATCH', `/api/collection/${id}/cover`, { source: 'musicbrainz' })).body.record;
  assert.equal(back.coverSource, 'musicbrainz');
  assert.equal(back.coverUrl, '/demo-data/art/opera.jpg');
});

test('search finds albums by any words, ignoring case, accents and punctuation', async () => {
  const { call } = demo();
  const simple = async (query: string) => titles((await call<SearchResultPage>('POST', '/api/search/groups', { query, page: 1, pageSize: 10 })).body);
  assert.deepEqual(await simple('dark side'), ['The Dark Side of the Moon']);
  assert.deepEqual(await simple('pink FLOYD wall!'), ['The Wall']);
  assert.deepEqual(await simple('opéra'), ['A Night at the Opera']);
  assert.deepEqual(await simple('nothing like this'), []);
});

test('advanced search, artist pages and label pages filter the same albums', async () => {
  const { search } = demo();
  assert.deepEqual(titles(await search({ artist: 'pink floyd', year: '1973' })), ['The Dark Side of the Moon', 'Money']);
  assert.deepEqual(titles(await search({ artistId: 'floyd', primaryTypes: ['album'] })), ['The Dark Side of the Moon', 'The Wall']);
  assert.deepEqual(titles(await search({ artistId: 'floyd', primaryTypes: ['single', 'ep'] })), ['Money']);
  assert.deepEqual(titles(await search({ artistId: 'floyd', excludePrimaryTypes: ['album', 'single', 'ep'] })), []);
  assert.deepEqual(titles(await search({ labelId: 'harvest', primaryTypes: ['album'] })), ['The Dark Side of the Moon']);
  assert.deepEqual(titles(await search({ label: 'harvest' })), ['The Dark Side of the Moon']);
});

test('results come in pages', async () => {
  const { search } = demo();
  const page = await search({ artistId: 'floyd' }, { page: 2, pageSize: 2 });
  assert.deepEqual(titles(page), ['Money']);
  assert.equal(page.total, 3);
  assert.equal(page.hasMore, false);
  assert.equal((await search({ artistId: 'floyd' }, { pageSize: 2 })).hasMore, true);
});

test('artists, labels, similar artists and songs all come from the demo', async () => {
  const { call, collection } = demo();
  const found = async (kind: string, query: string) =>
    (await call<{ entities: Array<{ name: string }> }>('POST', `/api/search/${kind}`, { query })).body.entities.map(({ name }) => name);
  assert.deepEqual(await found('artists', 'floyd'), ['Pink Floyd']);
  assert.deepEqual(await found('labels', 'harv'), ['Harvest']);
  assert.deepEqual((await call('GET', '/api/artists/floyd/similar')).body, { artists: [{ id: 'queen', name: 'Queen' }] });
  assert.deepEqual((await call('GET', '/api/artists/of-album/moon')).body, { artist: { id: 'floyd', name: 'Pink Floyd' } });
  assert.deepEqual((await call('GET', '/api/artists/of-album/unknown')).body, { artist: null });
  const moon = (await collection())[1];
  assert.equal((await call<{ label: string }>('GET', `/api/records/${moon.id}/details`)).body.label, 'Harvest');
});

test('the demo knows where to listen to its albums and artists', async () => {
  const { call } = demo();
  assert.deepEqual((await call('GET', '/api/artists/floyd/listening-links')).body, { listeningLinks: { spotify: 'https://open.spotify.com/artist/floyd' } });
  assert.deepEqual((await call('GET', '/api/artists/queen/listening-links')).body, { listeningLinks: {} });
  const { listeningLinks } = (await call<SearchGroupReleases>('GET', '/api/search/groups/wall/releases')).body;
  assert.deepEqual(listeningLinks, { spotify: 'https://open.spotify.com/album/wall' });
});

test("the demo knows what else its artists made", async () => {
  const { artists, waiting } = (await demo().call<OwnedArtists>('GET', '/api/owned-artists')).body;
  assert.equal(waiting, 0);
  const floyd = artists.find(({ id }) => id === 'floyd')!;
  assert.deepEqual([floyd.name, floyd.ownedIds], ['Pink Floyd', ['moon']]);
  assert.ok(floyd.studioAlbums.some(({ releaseGroupId }) => releaseGroupId === 'wall'));
});

test('the demo suggests albums by similar artists', async () => {
  const { artists } = (await demo().call<{ artists: SimilarArtistAlbums[] }>('GET', '/api/similar-albums/moon')).body;
  assert.deepEqual(artists.map(({ name, albums }) => [name, albums.map(({ releaseGroupId }) => releaseGroupId)]), [['Queen', ['opera']]]);
});

test('a photo of an owned sleeve is recognised, and anything else never reaches an AI', async () => {
  const { call } = demo();
  const known = (await call<{ matched: boolean; record: VinylRecord }>('POST', '/api/scan', { base64Image: 'photo of moon' })).body;
  assert.equal(known.matched, true);
  assert.equal(known.record.title, 'The Dark Side of the Moon');
  assert.deepEqual((await call('POST', '/api/scan', { base64Image: 'a cat' })).body, { matched: false, limitReached: true });
  assert.deepEqual((await call('GET', '/api/scan/quota')).body, { used: 0, limit: 0, remaining: 0, canReset: false });
});

test('Add many keeps photos to review, and adds the album chosen for each', async () => {
  const { call, collection } = demo();
  await call('POST', '/api/captures', { id: 'owned', photo: 'moon' });
  await call('POST', '/api/captures', { id: 'other', photo: 'cat' });
  await call('POST', '/api/captures', { id: 'other', photo: 'cat' });
  const tray = async () => (await call<CaptureTray>('GET', '/api/captures')).body;
  assert.deepEqual((await tray()).items.map(({ id, status }) => [id, status]), [['owned', 'possibly_owned'], ['other', 'unrecognised']]);
  assert.equal((await tray()).isRunning, false);

  const wall = { releaseGroupId: 'wall', artist: 'Pink Floyd', title: 'The Wall', releaseGroupUrl: 'https://musicbrainz.org/release-group/wall' };
  assert.equal((await call<{ status: string }>('PATCH', '/api/captures/other', { action: 'choose', group: wall })).body.status, 'ready');
  assert.equal((await call<{ status: string }>('PATCH', '/api/captures/owned', { action: 'not_this_one' })).body.status, 'unrecognised');
  assert.deepEqual((await call('POST', '/api/captures/add', { ids: ['other', 'owned'] })).body, { added: ['other'], alreadyOwned: [], skipped: ['owned'] });
  assert.equal((await collection())[0].title, 'The Wall');
  await call('DELETE', '/api/captures/owned');
  assert.deepEqual((await tray()).items, []);
});

test('visitors get what an ordinary account gets, not an admin', async () => {
  assert.deepEqual((await demo().call('GET', '/api/features')).body, { liveLookup: false });
  assert.deepEqual((await demo().call('GET', '/api/scan-history')).body, { entries: [] });
});

test('an album the demo does not know can be saved and matched later', async () => {
  const { call, collection } = demo();
  const { body } = await call<{ record: VinylRecord }>('POST', '/api/collection/unmatched', { artist: 'Pink Floid', title: 'The Wal', photo: 'abc' });
  assert.equal(body.record.releaseGroupId, undefined);
  assert.equal(body.record.coverSource, 'user');

  await call('POST', `/api/collection/${body.record.id}/match`, { releaseGroupId: 'wall', artist: 'Pink Floyd', title: 'The Wall', releaseDate: '1979-11-30' });
  const wall = (await collection()).find(({ releaseGroupId }) => releaseGroupId === 'wall');
  assert.deepEqual([wall?.id, wall?.title, wall?.artist, wall?.coverUrl], [body.record.id, 'The Wall', 'Pink Floyd', body.record.coverUrl]);
});

test('the demo compares no covers, as its albums already share their pictures with the collection', async () => {
  const { call } = demo();
  assert.deepEqual((await call('POST', '/api/cover-matches', { photo: 'abc', releaseGroupIds: ['wall'] })).body, { matches: [] });
  assert.deepEqual((await call('POST', '/api/cover-matches/wider', { photo: 'abc', intent: { title: 'x' }, seen: [] })).body, { groups: [] });
});

test('saving an album the visitor already has leads to the one they have', async () => {
  const { call } = demo();
  const names = { artist: 'Pink Floid', title: 'The Wal' };
  const { body } = await call<{ record: VinylRecord }>('POST', '/api/collection/unmatched', names);
  const again = await call<{ record: VinylRecord }>('POST', '/api/collection/unmatched', names, 409);
  assert.equal(again.body.record?.id, body.record.id);
});

test('a wrong match can be undone in the demo', async () => {
  const { call, collection } = demo();
  const { body } = await call<{ record: VinylRecord }>('POST', '/api/collection/unmatched', { artist: 'Pink Floid', title: 'The Wal', photo: 'abc' });
  await call('POST', `/api/collection/${body.record.id}/match`, { releaseGroupId: 'wall', artist: 'Pink Floyd', title: 'The Wall' });
  const undone = await call<{ records: VinylRecord[] }>('POST', `/api/collection/${body.record.id}/unmatch`);
  assert.deepEqual(undone.body.records, [body.record]);
  assert.deepEqual((await collection()).find(({ id }) => id === body.record.id), body.record);
});

test('undoing a match that joined two albums in the demo separates them, even after a reload', async () => {
  const first = demo();
  const before = await first.collection();
  const { body } = await first.call<{ record: VinylRecord }>('POST', '/api/collection/unmatched', { artist: 'Pink Floid', title: 'The Moon', photo: 'abc' });
  await first.call('POST', `/api/collection/${body.record.id}/match`, { releaseGroupId: 'moon', artist: 'Pink Floyd', title: 'The Dark Side of the Moon' });
  const { call, collection } = demo(first.store.state);
  const moon = (await collection()).find(({ releaseGroupId }) => releaseGroupId === 'moon')!;
  assert.deepEqual([moon.coverSource, moon.matchedFrom?.title, moon.matchedFrom?.joined], ['user', 'The Moon', true]);
  await call('POST', `/api/collection/${moon.id}/unmatch`);
  assert.deepEqual(await collection(), [body.record, ...before]);
});

test("the demo's own albums can be unmatched", async () => {
  const { call, collection } = demo();
  const [opera] = await collection();
  await call('POST', `/api/collection/${opera.id}/unmatch`);
  const [{ title, releaseGroupId, musicBrainzId, coverUrl }] = await collection();
  assert.deepEqual([title, releaseGroupId, musicBrainzId, coverUrl], ['A Night at the Opera', undefined, undefined, undefined]);
  await call('POST', `/api/collection/${opera.id}/unmatch`, undefined, 409);
});
