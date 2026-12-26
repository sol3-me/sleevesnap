import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeFrom, whenStill, type Place } from './coverDrop';

const at = (x: number): Place => ({ x, y: -200, scale: 3 });

test('the cover starts where it is on the shelf, as big as it is there', () => {
  assert.deepEqual(placeFrom({ left: 300, top: 100, width: 168 }, { left: 20, top: 500, width: 56 }), { x: 280, y: -400, scale: 3 });
});

test('it drops once the shelf has stopped moving', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let x = 0;
  let isMoving = true;
  const drops: Array<Place | undefined> = [];
  whenStill(() => at(isMoving ? (x += 40) : x), (place) => drops.push(place));
  t.mock.timers.tick(700);
  assert.equal(drops.length, 0, 'while it moves');
  isMoving = false;
  t.mock.timers.tick(400);
  assert.deepEqual(drops, [at(x)]);
  t.mock.timers.tick(5000);
  assert.equal(drops.length, 1, 'only once');
});

test('it waits a moment first, so sliding past records drops nothing', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let drops = 0;
  const stop = whenStill(() => at(0), () => drops++);
  t.mock.timers.tick(200);
  assert.equal(drops, 0);
  stop();
  t.mock.timers.tick(5000);
  assert.equal(drops, 0, 'after moving on to the next record');
});

test('a cover that never shows on the shelf still turns up', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const drops: Array<Place | undefined> = [];
  whenStill(() => undefined, (place) => drops.push(place));
  t.mock.timers.tick(2000);
  assert.deepEqual(drops, [undefined]);
});

test('nothing drops while the slider is held, however long it stays at a record', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let isHeld = true;
  const drops: Array<Place | undefined> = [];
  whenStill(() => at(0), (place) => drops.push(place), () => isHeld);
  t.mock.timers.tick(10_000);
  assert.equal(drops.length, 0, 'while held');
  isHeld = false;
  t.mock.timers.tick(150);
  assert.deepEqual(drops, [at(0)], 'soon after letting go');
  t.mock.timers.tick(5000);
  assert.equal(drops.length, 1, 'only once');
});

test('letting go while the shelf still moves waits for it to stop', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let isHeld = true;
  let isMoving = true;
  let x = 0;
  let drops = 0;
  whenStill(() => at(isMoving ? (x += 40) : x), () => drops++, () => isHeld);
  // Longer than it would wait for a shelf that never stops, which only counts from letting go.
  t.mock.timers.tick(10_000);
  isHeld = false;
  t.mock.timers.tick(500);
  assert.equal(drops, 0, 'while it moves');
  isMoving = false;
  t.mock.timers.tick(300);
  assert.equal(drops, 1);
});
