import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, test } from 'node:test';

// db.ts reads CACHE_DB_PATH when it's loaded, so this comes first.
process.env.CACHE_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sleevesnap-responses-test-')), 'cache.db');
const { db, initDb } = await import('../../db.js');
const { createResponseCache } = await import('./responseCache.js');
initDb();
beforeEach(() => void db.exec('DELETE FROM musicbrainz_responses'));

const KEEP = 1000;
/** Answers with how many times it was asked, or fails. */
function musicBrainz() {
  const state = { asked: 0, isBusy: false };
  const answer = async () => {
    state.asked += 1;
    if (state.isBusy) throw new Error('busy');
    return { answer: state.asked };
  };
  return { state, answer };
}

test('an answer is kept, even after a restart, until it is too old', async () => {
  let now = 5000;
  const { answer } = musicBrainz();
  const load = () => createResponseCache({ now: () => now }).load('/a', KEEP, answer);
  assert.deepEqual(await load(), { answer: 1 });
  now += KEEP - 1;
  assert.deepEqual(await load(), { answer: 1 });
  now += 1;
  assert.deepEqual(await load(), { answer: 2 });
});

test('each address has its own answer', async () => {
  const { answer } = musicBrainz();
  const cache = createResponseCache();
  await cache.load('/a', KEEP, answer);
  assert.deepEqual(await cache.load('/b', KEEP, answer), { answer: 2 });
});

test('people asking for the same thing at once share one request', async () => {
  const { state, answer } = musicBrainz();
  const cache = createResponseCache();
  await Promise.all([cache.load('/a', KEEP, answer), cache.load('/a', KEEP, answer), cache.load('/a', KEEP, answer)]);
  assert.equal(state.asked, 1);
});

test('an old answer is better than none when MusicBrainz is busy', async () => {
  let now = 5000;
  const { state, answer } = musicBrainz();
  const cache = createResponseCache({ now: () => now });
  await cache.load('/a', KEEP, answer);
  now += KEEP * 5;
  state.isBusy = true;
  assert.deepEqual(await cache.load('/a', KEEP, answer), { answer: 1 });
  state.isBusy = false;
  assert.deepEqual(await cache.load('/a', KEEP, answer), { answer: 3 });
});

test('a failure is passed on and not kept', async () => {
  const { state, answer } = musicBrainz();
  const cache = createResponseCache();
  state.isBusy = true;
  await assert.rejects(cache.load('/a', KEEP, answer), /busy/);
  state.isBusy = false;
  assert.deepEqual(await cache.load('/a', KEEP, answer), { answer: 2 });
});

test('the oldest answers make way, so the database stays small', async () => {
  let now = 5000;
  const { state, answer } = musicBrainz();
  const cache = createResponseCache({ maxResponses: 2, now: () => now });
  for (const url of ['/a', '/b', '/c']) {
    await cache.load(url, KEEP, answer);
    now += 1;
  }
  await cache.load('/b', KEEP, answer);
  await cache.load('/c', KEEP, answer);
  assert.equal(state.asked, 3);
  await cache.load('/a', KEEP, answer);
  assert.equal(state.asked, 4);
});
