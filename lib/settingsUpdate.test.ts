import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import type { UserSettings } from '../services/settingsService';
import { settingsQueryKey, settingsUpdate } from './settingsUpdate.js';

function choose(save: () => Promise<UserSettings>) {
  const queryClient = new QueryClient();
  queryClient.setQueryData<UserSettings>(settingsQueryKey, { cardSize: 'M', preferredFormat: 'Vinyl', preferredRegion: null });
  const failures: unknown[] = [];
  const update = new MutationObserver(queryClient, settingsUpdate(queryClient, save, (error) => failures.push(error)));
  const done = update.mutate({ cardSize: 'L' }).catch(() => undefined);
  return { done, failures, shown: () => queryClient.getQueryData<UserSettings>(settingsQueryKey) };
}

test('a choice shows without waiting for it to save', async () => {
  let finish = (_: UserSettings) => {};
  const { done, failures, shown } = choose(() => new Promise((resolve) => (finish = resolve)));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(shown(), { cardSize: 'L', preferredFormat: 'Vinyl', preferredRegion: null });
  finish({ cardSize: 'L', preferredFormat: 'Vinyl', preferredRegion: null });
  await done;
  assert.equal(failures.length, 0);
});

test('a choice that could not be saved stays, and says so', async () => {
  const { done, failures, shown } = choose(() => Promise.reject(new Error('offline')));
  await done;
  assert.equal(shown()?.cardSize, 'L');
  assert.equal(failures.length, 1);
});
