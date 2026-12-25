import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SLEEVE } from './bookcase';
import { phoneFraming } from './phoneFraming';

/** The space above and below the record that's out. */
const gaps = (tall: number) => {
  const { above, size, lift } = phoneFraming(tall);
  const top = above - lift - SLEEVE * size;
  return { top, bottom: tall - top - SLEEVE * size };
};

test('at the normal shelf size, the record that is out sits in the middle', () => {
  // 280px tall, on phones from about 430 to 320px wide.
  for (const tall of [280, 311, 345, 378]) {
    const { top, bottom } = gaps(tall);
    assert.ok(Math.abs(top - bottom) < 1, `${tall}: ${Math.round(top)} above, ${Math.round(bottom)} below`);
  }
});

test('on a bigger shelf, it is held clear of the row it came from', () => {
  for (const tall of [459, 524, 600]) assert.ok(phoneFraming(tall).lift >= SLEEVE, `${tall}`);
});

test('it stays in view and moves smoothly while the shelf changes size', () => {
  for (let tall = 280; tall < 600; tall++) {
    const { top, bottom } = gaps(tall);
    assert.ok(top >= 8 && bottom >= 8, `${tall} is in view`);
    assert.ok(Math.abs(gaps(tall + 1).top - top) < 4, `${tall} does not jump`);
  }
});
