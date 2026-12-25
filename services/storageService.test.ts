import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import * as storage from './storageService.js';

const { getCollection, removeRecord } = storage;

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

// An empty answer would look like an empty collection, and saving an album
// from that would drop the editions already owned.
test('a collection that fails to load is an error, not an empty collection', async () => {
  globalThis.fetch = async () => new Response('{}', { status: 429 });
  await assert.rejects(() => getCollection());
});

test('a record that could not be removed is an error', async () => {
  globalThis.fetch = async () => new Response('{}', { status: 500 });
  await assert.rejects(() => removeRecord('r1'));
});

test('saving an unmatched album you already have leads to the one you have', async () => {
  const answer = (status: number) => async () => Response.json({ record: { id: 'mine' } }, { status });
  globalThis.fetch = answer(409);
  assert.deepEqual(await storage.saveUnmatched?.({ artist: 'A', title: 'T' }), { record: { id: 'mine' }, isNew: false });
  globalThis.fetch = answer(201);
  assert.deepEqual(await storage.saveUnmatched?.({ artist: 'A', title: 'T' }), { record: { id: 'mine' }, isNew: true });
});
