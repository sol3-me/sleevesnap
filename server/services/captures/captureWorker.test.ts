import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import type { VisionIdentifyResult } from '../visionProvider/index.js';
import type { CaptureWorkerDeps } from './captureWorker.js';
import type { CaptureGroup } from './matchAlbum.js';

const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-capture-worker-test-'));
process.env.CACHE_DB_PATH = path.join(scratchDir, 'cache.db');
process.env.VISION_DAILY_LIMIT = '3';

const { db, initDb, getUserVisionCallCount, resetUserVisionCalls } = await import('../../db.js');
const { refreshLiveConfig, resetLiveConfig } = await import('../../liveConfig.js');
const store = await import('./captureStore.js');
const { createCaptureWorker } = await import('./captureWorker.js');

initDb();

const RATED_R: CaptureGroup = {
  releaseGroupId: 'rated-r',
  artist: 'Queens of the Stone Age',
  title: 'Rated R',
  primaryType: 'Album',
  releaseGroupUrl: 'https://musicbrainz.org/release-group/rated-r',
};
const sure = { artist: RATED_R.artist, title: RATED_R.title, confidence: 0.95 };
const sleeve = (...guesses: VisionIdentifyResult['guesses']): VisionIdentifyResult => ({ isAlbumCover: true, guesses });

const START = Date.parse('2026-12-22T10:00:00Z');
const RETRY_MS = 30_000;
let clock = START;
const today = () => new Date(clock).toISOString().slice(0, 10);

afterEach(() => {
  db.exec('DELETE FROM capture_items; DELETE FROM user_vision_call_tracker;');
  resetLiveConfig();
  clock = START;
});

let created = 0;
function addPhoto(id: string, uid = 'user-a', email?: string) {
  created += 1;
  store.insertCapture(
    { uid, email, emailVerified: Boolean(email) },
    { id, photoId: `photo-${id}`, photoUrl: `/covers/captures/photo-${id}.jpg`, phash: '0'.repeat(16), possibleOwnedId: null, status: 'queued' },
    START + created,
  );
}

function setup(overrides: Partial<CaptureWorkerDeps> = {}) {
  const aiCalls: string[] = [];
  const searches: string[] = [];
  const looseSearches: string[] = [];
  const identify = overrides.identify ?? (async () => sleeve(sure));
  const searchGroups = overrides.searchGroups ?? (async () => [RATED_R]);
  const searchSimilar = overrides.searchSimilar ?? (async () => []);
  const worker = createCaptureWorker({
    storage: { get: async (key) => Buffer.from(key) },
    now: () => clock,
    retryDelayMs: RETRY_MS,
    ...overrides,
    identify: (photo, requestId) => {
      aiCalls.push(photo.toString());
      return identify(photo, requestId);
    },
    searchGroups: (intent) => {
      searches.push(intent.title);
      return searchGroups(intent);
    },
    searchSimilar: (intent) => {
      looseSearches.push(intent.title);
      return searchSimilar(intent);
    },
  });
  return { worker, aiCalls, searches, looseSearches };
}

const item = (id: string, uid = 'user-a') => store.getCapture(uid, id);
const statuses = (uid = 'user-a') => store.listCaptures(uid).map((i) => i.status);

test('a confident photo becomes ready with its album chosen', async () => {
  addPhoto('one');
  const { worker, aiCalls } = setup();
  await worker.drain();
  assert.equal(item('one')?.status, 'ready');
  assert.equal(item('one')?.chosenGroup?.releaseGroupId, 'rated-r');
  assert.deepEqual(aiCalls, ['captures/photo-one.jpg']);
  assert.equal(getUserVisionCallCount(today(), 'user-a'), 1);
});

test('an unsure guess needs a choice, with the matches kept', async () => {
  addPhoto('one');
  const { worker } = setup({ identify: async () => sleeve({ ...sure, confidence: 0.6 }) });
  await worker.drain();
  assert.equal(item('one')?.status, 'needs_choice');
  assert.equal(item('one')?.chosenGroup, null);
  assert.deepEqual(item('one')?.matchedGroups.map((g) => g.releaseGroupId), ['rated-r']);
});

test('looks up later guesses only while earlier ones find nothing, and at most three', async () => {
  addPhoto('one');
  const guesses = ['A', 'B', 'C', 'D'].map((title) => ({ artist: 'X', title, confidence: 0.5 }));
  const first = setup({
    identify: async () => sleeve(...guesses),
    searchGroups: async ({ title }) => (title === 'B' ? [RATED_R] : []),
  });
  await first.worker.drain();
  assert.deepEqual(first.searches, ['A', 'B']);
  assert.equal(item('one')?.status, 'needs_choice');

  addPhoto('two');
  const second = setup({ identify: async () => sleeve(...guesses), searchGroups: async () => [] });
  await second.worker.drain();
  assert.deepEqual(second.searches, ['A', 'B', 'C']);
  assert.equal(item('two')?.status, 'unrecognised');
  assert.equal(item('two')?.guesses.length, 4, 'guesses are kept so a manual search can start from them');
});

test('similar albums are offered as a choice, never accepted, and only when nothing matches', async () => {
  addPhoto('one');
  // Even a similar album with exactly the guessed name needs a person to confirm it.
  const similar = setup({
    identify: async () => sleeve(sure, { ...sure, title: 'B' }),
    searchGroups: async () => [],
    searchSimilar: async () => [RATED_R],
  });
  await similar.worker.drain();
  assert.deepEqual(similar.looseSearches, ['Rated R'], 'one looser search, for the best guess');
  assert.equal(item('one')?.status, 'needs_choice');
  assert.equal(item('one')?.chosenGroup, null);
  assert.deepEqual(item('one')?.matchedGroups.map((g) => g.releaseGroupId), ['rated-r']);

  addPhoto('two');
  const exact = setup();
  await exact.worker.drain();
  assert.deepEqual(exact.looseSearches, []);
});

test('a photo that is not a sleeve, or gets no guesses, is unrecognised', async () => {
  addPhoto('cat');
  await setup({ identify: async () => ({ isAlbumCover: false, guesses: [] }) }).worker.drain();
  assert.equal(item('cat')?.status, 'unrecognised');
  assert.equal(item('cat')?.error, 'not_a_sleeve');

  addPhoto('blur');
  await setup({ identify: async () => sleeve() }).worker.drain();
  assert.equal(item('blur')?.status, 'unrecognised');
  assert.equal(item('blur')?.error, null);
});

test('pays for AI once when MusicBrainz fails and then recovers', async () => {
  addPhoto('one');
  let down = true;
  const { worker, aiCalls } = setup({
    searchGroups: async () => {
      if (down) throw new Error('503');
      return [RATED_R];
    },
  });
  await worker.drain();
  assert.equal(item('one')?.status, 'identified');

  down = false;
  await worker.drain();
  assert.equal(item('one')?.status, 'identified', 'waits before trying again');

  clock += RETRY_MS;
  await worker.drain();
  assert.equal(item('one')?.status, 'ready');
  assert.equal(aiCalls.length, 1);
  assert.equal(getUserVisionCallCount(today(), 'user-a'), 1);
});

test('gives up after three attempts, waiting longer each time', async () => {
  addPhoto('one');
  const { worker, searches } = setup({ searchGroups: async () => { throw new Error('503'); } });
  await worker.drain();
  clock += RETRY_MS;
  await worker.drain();
  assert.equal(searches.length, 2);
  clock += RETRY_MS;
  await worker.drain();
  assert.equal(searches.length, 2, 'the second wait is longer');
  clock += RETRY_MS;
  await worker.drain();
  assert.equal(searches.length, 3);
  assert.equal(item('one')?.status, 'failed');
  assert.equal(item('one')?.guesses.length, 1, 'the paid result survives');
});

test('an AI outage costs no scans', async () => {
  addPhoto('one');
  const { worker, aiCalls } = setup({ identify: async () => ({ ...sleeve(), noProviderAnswered: true }) });
  await worker.drain();
  assert.equal(aiCalls.length, 1);
  assert.equal(item('one')?.status, 'queued');
  assert.equal(getUserVisionCallCount(today(), 'user-a'), 0);
});

test('a missing photo fails without spending a scan', async () => {
  addPhoto('one');
  const { worker, aiCalls } = setup({ storage: { get: async () => null } });
  await worker.drain();
  assert.equal(item('one')?.status, 'failed');
  assert.equal(aiCalls.length, 0);
  assert.equal(getUserVisionCallCount(today(), 'user-a'), 0);
});

test('stops at the daily limit, then resumes after a reset and on a new day', async () => {
  for (let i = 0; i < 9; i += 1) addPhoto(`p${i}`);
  const { worker, aiCalls } = setup();
  await worker.drain();
  assert.deepEqual(statuses(), [...Array(3).fill('ready'), ...Array(6).fill('waiting_for_scans')]);

  resetUserVisionCalls(today(), 'user-a');
  await worker.drain();
  assert.equal(statuses().filter((s) => s === 'ready').length, 6);

  clock = Date.parse('2026-12-23T00:00:01Z');
  await worker.drain();
  assert.equal(statuses().filter((s) => s === 'ready').length, 9);
  assert.equal(aiCalls.length, 9);
});

test('a lookup already paid for finishes even at the limit', async () => {
  for (let i = 0; i < 3; i += 1) addPhoto(`p${i}`);
  let down = true;
  const { worker } = setup({
    searchGroups: async () => {
      if (down) throw new Error('503');
      return [RATED_R];
    },
  });
  await worker.drain();
  assert.deepEqual(statuses(), Array(3).fill('identified'));
  down = false;
  clock += RETRY_MS;
  await worker.drain();
  assert.deepEqual(statuses(), Array(3).fill('ready'));
});

test("a restarted worker finishes the work under the person's own limit", async () => {
  await refreshLiveConfig({
    load: async () => ({ scan_limits: JSON.stringify({ default: 1, adminLimit: 50, admins: ['owner@example.com'] }) }),
  });
  for (let i = 0; i < 5; i += 1) addPhoto(`p${i}`, 'user-admin', 'owner@example.com');
  await setup().worker.drain();
  assert.deepEqual(statuses('user-admin'), Array(5).fill('ready'));
});

test('two people take turns', async () => {
  addPhoto('a1');
  addPhoto('a2');
  addPhoto('a3');
  addPhoto('b1', 'user-b');
  const { worker, aiCalls } = setup();
  await worker.drain();
  assert.equal(aiCalls.length, 4);
  assert.ok(aiCalls.indexOf('captures/photo-b1.jpg') <= 1, `b waited behind a: ${aiCalls.join(', ')}`);
});

test('an item discarded while being identified stays gone', async () => {
  addPhoto('one');
  const { worker, aiCalls, searches } = setup({
    identify: async () => {
      store.deleteCapture('user-a', 'one');
      return sleeve(sure);
    },
  });
  await worker.drain();
  assert.equal(aiCalls.length, 1);
  assert.equal(searches.length, 0);
  assert.equal(item('one'), undefined);
});

test('one broken photo does not stop the rest', async () => {
  addPhoto('bad');
  addPhoto('good');
  const { worker } = setup({
    identify: async (photo) => {
      if (photo.toString().includes('bad')) throw new Error('boom');
      return sleeve(sure);
    },
  });
  await worker.drain();
  assert.equal(item('good')?.status, 'ready');
  assert.equal(item('bad')?.status, 'queued');
  assert.equal(getUserVisionCallCount(today(), 'user-a'), 1, 'the failed call is refunded');
});

test('work added while running is picked up by the same run', async () => {
  addPhoto('one');
  let added = false;
  const { worker } = setup({
    searchGroups: async () => {
      if (!added) {
        added = true;
        addPhoto('two');
        worker.kick();
      }
      return [RATED_R];
    },
  });
  await worker.drain();
  assert.deepEqual(statuses(), ['ready', 'ready']);
});
