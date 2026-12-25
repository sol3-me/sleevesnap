import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScanProgress } from '../types';
import { scanSteps } from './scanProgress';

const states = (progress: ScanProgress) => scanSteps(progress).map(({ state }) => state);
const search = { step: 'musicbrainz', bestGuess: 'Rated R', checked: 1, total: 3 } as const;

test('one step is active at a time, with the earlier ones done', () => {
  assert.deepEqual(states({ step: 'collection' }), ['active', 'waiting', 'waiting']);
  assert.deepEqual(states({ step: 'ai' }), ['done', 'active', 'waiting']);
  assert.deepEqual(states(search), ['done', 'done', 'active']);
});

test('the AI and MusicBrainz are named as separate steps', () => {
  const labels = scanSteps({ step: 'collection' }).map(({ label }) => label);
  assert.match(labels[1] ?? '', /AI/);
  assert.match(labels[2] ?? '', /MusicBrainz/);
});

test('searching shows what the AI thought and how many guesses are checked', () => {
  const [, ai, musicBrainz] = scanSteps(search);
  assert.match(ai?.detail ?? '', /Rated R/);
  assert.equal(musicBrainz?.detail, '1 of 3 guesses checked');
  assert.equal(scanSteps({ ...search, checked: 0, total: 1 })[2]?.detail, undefined, 'no count worth showing for one guess');
});

test('searching shows how many covers have been compared with the photo', () => {
  const detail = (compared: number, total = 3) => scanSteps({ ...search, total, compared })[2]?.detail;
  assert.equal(detail(5), '1 of 3 guesses checked, 5 covers compared');
  assert.equal(detail(1), '1 of 3 guesses checked, 1 cover compared');
  assert.equal(detail(0), '1 of 3 guesses checked');
  assert.equal(detail(5, 1), '5 covers compared');
});

test('slower turns are explained', () => {
  assert.match(scanSteps({ step: 'ai', retrying: true })[1]?.detail ?? '', /another AI/);
  assert.match(scanSteps({ ...search, checked: 3, loosening: true })[2]?.detail ?? '', /similar/);
});
