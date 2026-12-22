import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { UploadRejectedError } from '../lib/uploadQueue.js';
import { addCaptures, discardCapture, getCaptures, updateCapture, uploadCapture } from './captureService.js';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function reply(status: number, body: unknown) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(init.body as string) : undefined });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return calls;
}

async function errorFrom(run: () => Promise<unknown>): Promise<Error | null> {
  try {
    await run();
    return null;
  } catch (err) {
    return err as Error;
  }
}

test('uploads a photo with its id', async () => {
  const calls = reply(202, {});
  await uploadCapture('id-1', 'abc');
  assert.deepEqual(calls, [{ url: '/api/captures', method: 'POST', body: { id: 'id-1', photo: 'abc' } }]);
});

test('only a real refusal stops an upload being retried', async () => {
  for (const status of [400, 409, 413]) {
    reply(status, { error: 'Your tray is full' });
    const err = await errorFrom(() => uploadCapture('id', 'abc'));
    assert.ok(err instanceof UploadRejectedError, String(status));
    assert.equal(err.message, 'Your tray is full');
  }
  // 401 can be a token mid-refresh, so it must not strand the photo.
  for (const status of [401, 429, 500, 503]) {
    reply(status, {});
    const err = await errorFrom(() => uploadCapture('id', 'abc'));
    assert.ok(err && !(err instanceof UploadRejectedError), String(status));
  }
});

test('the other calls use the right routes and surface server errors', async () => {
  let calls = reply(200, { items: [], isRunning: true });
  assert.equal((await getCaptures()).isRunning, true);

  calls = reply(200, { id: 'x' });
  assert.equal((await updateCapture('x', { action: 'retry' }))?.id, 'x');
  await discardCapture('x');
  assert.deepEqual(calls, [
    { url: '/api/captures/x', method: 'PATCH', body: { action: 'retry' } },
    { url: '/api/captures/x', method: 'DELETE', body: undefined },
  ]);

  calls = reply(200, { added: ['x'], alreadyOwned: [], skipped: [] });
  assert.deepEqual((await addCaptures(['x'])).added, ['x']);
  assert.deepEqual(calls[0], { url: '/api/captures/add', method: 'POST', body: { ids: ['x'] } });

  reply(409, { error: 'This photo has changed' });
  assert.equal((await errorFrom(() => updateCapture('x', { action: 'retry' })))?.message, 'This photo has changed');
});
