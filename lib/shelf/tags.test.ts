import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SPINE } from './bookcase';
import { spaceTags, tagSize } from './tags';

test('letter tags fit in front of a single record, whatever the letter', () => {
  for (const widest of [0.3, 0.75, 1.1]) {
    const { wide, font } = tagSize(widest);
    assert.ok(wide > 0 && wide < SPINE, `${wide} wide`);
    assert.ok(font > 0 && font * widest < wide, `letters ${font * widest} wide`);
  }
  assert.equal(tagSize(0.3).wide, tagSize(1.1).wide);
});

test('tags with longer text, such as decades, are wider rather than unreadable', () => {
  const { wide, font } = tagSize(1.9);
  assert.ok(wide > font * 1.9);
  assert.ok(font >= 12);
});

test('tags with room stay in front of their record', () => {
  assert.deepEqual(spaceTags([10, 60, 200], 30, 0, 300), [10, 60, 200]);
});

test('tags that would overlap move along rather than shrink', () => {
  assert.deepEqual(spaceTags([10, 26, 42], 30, 0, 300), [10, 41, 72]);
});

test('tags stay on their shelf', () => {
  assert.deepEqual(spaceTags([-5, 100], 30, 0, 300), [0, 100]);
  assert.deepEqual(spaceTags([230, 290], 30, 0, 300), [230, 270]);
  assert.deepEqual(spaceTags([260, 276], 30, 0, 300), [239, 270]);
});
