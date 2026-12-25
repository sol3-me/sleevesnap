import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browseSections, sectionAt } from './browsing';

const tab = (text: string, place: number, isEmpty = false) => ({ text, place, isEmpty });

test('each divider is a section holding the records up to the next one', () => {
  assert.deepEqual(browseSections([tab('A', 0), tab('B', 5), tab('C', 7)], 10), [
    { text: 'A', start: 0, end: 5 },
    { text: 'B', start: 5, end: 7 },
    { text: 'C', start: 7, end: 10 },
  ]);
});

test('a divider whose only record is on the player is left out', () => {
  assert.deepEqual(browseSections([tab('A', 0), tab('B', 5, true), tab('C', 5)], 8), [
    { text: 'A', start: 0, end: 5 },
    { text: 'C', start: 5, end: 8 },
  ]);
});

test('without dividers, records are in tens', () => {
  assert.deepEqual(browseSections([], 23), [
    { text: '1–10', start: 0, end: 10 },
    { text: '11–20', start: 10, end: 20 },
    { text: '21–23', start: 20, end: 23 },
  ]);
  assert.equal(browseSections([], 21).at(-1)?.text, '21');
});

test('finds the section a record is in', () => {
  const sections = browseSections([tab('A', 0), tab('B', 5)], 10);
  assert.equal(sectionAt(sections, 4)?.text, 'A');
  assert.equal(sectionAt(sections, 5)?.text, 'B');
  assert.equal(sectionAt(sections, 10), undefined);
});
