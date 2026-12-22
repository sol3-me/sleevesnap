import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createKeptPhoto, PhotoStore, wasIdentified } from './keptPhoto.js';

function memoryStore(): PhotoStore {
  const photos = new Map<string, string>();
  return {
    get: async (key) => photos.get(key),
    set: async (key, photo) => void photos.set(key, photo),
    delete: async (key) => void photos.delete(key),
  };
}

test('a kept photo is still there after coming back, until it is forgotten', async () => {
  const store = memoryStore();
  await createKeptPhoto(store, 'ben').keep('photo-1');
  assert.equal(await createKeptPhoto(store, 'ben').load(), 'photo-1');
  await createKeptPhoto(store, 'ben').forget();
  assert.equal(await createKeptPhoto(store, 'ben').load(), null);
});

test("someone else on the same device never sees another user's photo", async () => {
  const store = memoryStore();
  await createKeptPhoto(store, 'ben').keep('photo-1');
  assert.equal(await createKeptPhoto(store, 'sam').load(), null);
  await createKeptPhoto(store, 'sam').forget();
  assert.equal(await createKeptPhoto(store, 'ben').load(), 'photo-1');
});

test('a full or blocked store never stops a scan', async () => {
  const fail = async () => {
    throw new Error('QuotaExceededError');
  };
  const kept = createKeptPhoto({ get: fail, set: fail, delete: fail }, 'ben');
  await assert.doesNotReject(() => kept.keep('photo-1'));
  assert.equal(await kept.load(), null);
  await assert.doesNotReject(() => kept.forget());
});

test('only a match or a guess counts as identified', () => {
  const guess = { artist: 'Radiohead', title: 'Kid A', confidence: 0.9 };
  assert.equal(wasIdentified({ matched: true, record: { id: '1', artist: 'a', title: 't', dateAdded: 1 } }), true);
  assert.equal(wasIdentified({ matched: false, vision: { guesses: [guess] } }), true);
  assert.equal(wasIdentified({ matched: false, vision: { guesses: [] } }), false);
  for (const failure of [{}, { aiUnavailable: true }, { limitReached: true }, { notAlbumCover: true }]) {
    assert.equal(wasIdentified({ matched: false, ...failure }), false);
  }
});
