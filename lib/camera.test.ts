import assert from 'node:assert/strict';
import { test } from 'node:test';
import { focusAt, openRearCamera, videoPoint } from './camera.js';

interface Lens {
  id: string;
  label: string;
  /** Undefined means the browser reports nothing about focus. */
  focus?: string[];
}

/** Behaves like a phone: one lens open at a time, the first being what facingMode picks. */
function phone(lenses: Lens[]) {
  const opened: string[] = [];
  const applied: unknown[] = [];
  let inUse = 0;
  const devices = {
    enumerateDevices: async () => lenses.map((l) => ({ kind: 'videoinput', deviceId: l.id, label: l.label })),
    getUserMedia: async ({ video }: { video: { deviceId?: { exact: string } } }) => {
      if (inUse > 0) throw new DOMException('Camera in use', 'NotReadableError');
      const lens = video.deviceId ? lenses.find((l) => l.id === video.deviceId!.exact)! : lenses[0]!;
      opened.push(lens.id);
      inUse += 1;
      const track = {
        getCapabilities: () => (lens.focus ? { focusMode: lens.focus } : {}),
        getSettings: () => ({ deviceId: lens.id }),
        applyConstraints: async (c: unknown) => void applied.push(c),
        stop: () => void (inUse -= 1),
      };
      return { id: lens.id, getVideoTracks: () => [track], getTracks: () => [track] };
    },
  };
  return { devices: devices as unknown as MediaDevices, opened, applied };
}

const back = (id: string, focus?: string[]): Lens => ({ id, label: `camera2 ${id}, facing back`, focus });
const AUTOFOCUS = ['manual', 'single-shot', 'continuous'];

test('keeps the default lens when it can focus, and turns continuous focus on', async () => {
  const { devices, opened, applied } = phone([back('0', AUTOFOCUS), back('2', AUTOFOCUS)]);
  const stream = await openRearCamera(devices);
  assert.equal(stream.id, '0');
  assert.deepEqual(opened, ['0']);
  assert.deepEqual(applied, [{ advanced: [{ focusMode: 'continuous' }] }]);
});

test('switches from a fixed-focus lens to a rear one that can focus', async () => {
  const front = { id: '1', label: 'camera2 1, facing front', focus: AUTOFOCUS };
  const { devices, opened } = phone([back('2', ['manual']), front, back('0', AUTOFOCUS)]);
  const stream = await openRearCamera(devices);
  assert.equal(stream.id, '0');
  assert.deepEqual(opened, ['2', '0']);
});

test('goes back to the default lens when no rear lens can focus', async () => {
  const { devices } = phone([back('2'), back('0')]);
  assert.equal((await openRearCamera(devices)).id, '2');
});

test('does not cycle through lenses it cannot tell apart, such as on iPhone or a laptop', async () => {
  const { devices, opened } = phone([{ id: 'a', label: 'Back Camera' }, { id: 'b', label: 'Webcam' }]);
  assert.equal((await openRearCamera(devices)).id, 'a');
  assert.deepEqual(opened, ['a']);
});

test('tapping focuses once on that spot', async () => {
  const { devices, applied } = phone([back('0', AUTOFOCUS)]);
  const [track] = (await openRearCamera(devices)).getVideoTracks();
  applied.length = 0;
  assert.equal(await focusAt(track!, { x: 0.25, y: 0.5 }), true);
  assert.deepEqual(applied, [{ advanced: [{ focusMode: 'single-shot', pointsOfInterest: [{ x: 0.25, y: 0.5 }] }] }]);
});

test('tapping reports when the camera cannot be focused', async () => {
  const { devices, applied } = phone([back('0')]);
  const [track] = (await openRearCamera(devices)).getVideoTracks();
  applied.length = 0;
  assert.equal(await focusAt(track!, { x: 0.5, y: 0.5 }), false);
  assert.deepEqual(applied, []);
});

test('a tap maps to the same spot in the video, allowing for the cropped sides', () => {
  // 1920x1080 covering 400x600 is scaled by 600/1080, so only the middle 720px of its width shows.
  const point = videoPoint({ width: 400, height: 600 }, { width: 1920, height: 1080 }, { x: 0, y: 300 });
  assert.ok(Math.abs(point.x - 0.3125) < 0.001, `got ${point.x}`);
  assert.equal(point.y, 0.5);
});
