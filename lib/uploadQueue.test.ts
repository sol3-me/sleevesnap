import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUploadQueue, UploadRejectedError } from './uploadQueue.js';

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Uploads that finish only when the test says so. */
function manualUploads() {
  const calls: Array<{ id: string; photo: string; finish: () => void; fail: (err: Error) => void }> = [];
  const upload = (id: string, photo: string) =>
    new Promise<void>((resolve, reject) => calls.push({ id, photo, finish: resolve, fail: reject }));
  return { calls, upload };
}

test('uploads two at a time, in order, and counts what is left', async () => {
  const { calls, upload } = manualUploads();
  let uploaded = 0;
  const queue = createUploadQueue({ upload, onUploaded: () => { uploaded += 1; } });
  ['a', 'b', 'c'].forEach((photo) => queue.add(photo));
  await settle();
  assert.deepEqual(calls.map((c) => c.photo), ['a', 'b']);
  assert.deepEqual(queue.counts(), { taken: 3, uploading: 3, failed: 0, lastError: null });

  calls[0].finish();
  await settle();
  assert.deepEqual(calls.map((c) => c.photo), ['a', 'b', 'c']);
  assert.equal(queue.counts().uploading, 2);
  assert.equal(uploaded, 1);
});

test('a dropped connection is retried with the same id, waiting longer each time', async () => {
  const ids: string[] = [];
  const waits: number[] = [];
  const queue = createUploadQueue({
    upload: async (id) => {
      ids.push(id);
      if (ids.length < 4) throw new Error('offline');
    },
    wait: async (ms) => { waits.push(ms); },
  });
  queue.add('a');
  await settle();
  assert.equal(ids.length, 4);
  assert.equal(new Set(ids).size, 1);
  assert.deepEqual(waits, [2000, 4000, 8000]);
  assert.equal(queue.counts().uploading, 0);
});

test('the wait between retries never passes 30 seconds', async () => {
  const waits: number[] = [];
  let tries = 0;
  const queue = createUploadQueue({
    upload: async () => { if ((tries += 1) < 8) throw new Error('offline'); },
    wait: async (ms) => { waits.push(ms); },
  });
  queue.add('a');
  await settle();
  assert.equal(waits.length, 7);
  assert.equal(Math.max(...waits), 30_000);
});

test('a refused photo is kept until retried or discarded, and does not block others', async () => {
  let full = true;
  const sent: string[] = [];
  const queue = createUploadQueue({
    upload: async (_id, photo) => {
      if (full && photo !== 'c') throw new UploadRejectedError('Your tray is full');
      sent.push(photo);
    },
  });
  ['a', 'b', 'c'].forEach((photo) => queue.add(photo));
  await settle();
  assert.deepEqual(sent, ['c']);
  assert.deepEqual(queue.counts(), { taken: 3, uploading: 0, failed: 2, lastError: 'Your tray is full' });

  full = false;
  queue.retryFailed();
  await settle();
  assert.deepEqual(sent, ['c', 'a', 'b']);
  assert.deepEqual(queue.counts(), { taken: 3, uploading: 0, failed: 0, lastError: null });
});

test('discarding refused photos clears the count', async () => {
  const queue = createUploadQueue({ upload: async () => { throw new UploadRejectedError('bad'); } });
  queue.add('a');
  await settle();
  assert.equal(queue.counts().failed, 1);
  queue.discardFailed();
  assert.deepEqual(queue.counts(), { taken: 1, uploading: 0, failed: 0, lastError: null });
});

test('stopping sends nothing more, so photos never reach the next account', async () => {
  const { calls, upload } = manualUploads();
  const queue = createUploadQueue({ upload, wait: async () => {} });
  ['a', 'b', 'c'].forEach((photo) => queue.add(photo));
  await settle();
  assert.equal(calls.length, 2);
  queue.stop();
  calls[0].finish();
  calls[1].fail(new Error('offline'));
  await settle();
  assert.equal(calls.length, 2);
  assert.equal(queue.counts().uploading, 0);
});

test('tells subscribers about changes, with a stable value in between', async () => {
  const { calls, upload } = manualUploads();
  const queue = createUploadQueue({ upload });
  let changes = 0;
  const unsubscribe = queue.subscribe(() => { changes += 1; });
  queue.add('a');
  assert.equal(changes, 1);
  assert.equal(queue.counts(), queue.counts());
  unsubscribe();
  await settle();
  calls[0].finish();
  await settle();
  assert.equal(changes, 1);
});
