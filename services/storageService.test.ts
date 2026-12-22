import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { getCollection, removeRecord } from './storageService.js';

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
