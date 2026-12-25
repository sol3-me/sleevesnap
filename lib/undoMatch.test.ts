import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { VinylRecord } from '../types';
import { toAlbums } from './albums';
import { undoMatchPrompt } from './undoMatch';

const record = (fields: Partial<VinylRecord> = {}): VinylRecord => ({
  id: 'r',
  artist: 'Rockstar',
  title: 'Grand Theft Auto V',
  releaseGroupId: 'gta-v',
  dateAdded: 1,
  ...fields,
});
const promptFor = (...records: VinylRecord[]) => undoMatchPrompt(toAlbums(records)[0]);
const from = (title: string, joined: boolean, at = 1) => ({ title, artist: 'Various', joined, at });

test('it says which name the album goes back to', () => {
  const { title, description } = promptFor(record({ matchedFrom: from('GTA VI', false) }));
  assert.equal(title, 'Undo the match to "Grand Theft Auto V"?');
  assert.match(description, /goes back to "GTA VI" by Various/);
  assert.doesNotMatch(description, /edition/);
});

test('it says when ticked editions are lost', () => {
  assert.match(promptFor(record({ musicBrainzId: 'lp' })).description, /The edition you ticked is cleared/);
  const two = [record({ musicBrainzId: 'lp' }), record({ id: 'r2', musicBrainzId: 'cd' })];
  assert.match(promptFor(...two).description, /The 2 editions you ticked are cleared, leaving one record/);
});

test('after two albums were joined, it only offers to take the matched one back out', () => {
  const { title, description } = promptFor(record({ musicBrainzId: 'lp', matchedFrom: from('GTA VI', true) }));
  assert.equal(title, 'Take "GTA VI" back out?');
  assert.match(description, /"Grand Theft Auto V" stays/);
  assert.doesNotMatch(description, /cleared/);
});

test('the latest match is the one undone', () => {
  const older = record({ matchedFrom: from('Older', true, 1) });
  const newer = record({ id: 'r2', matchedFrom: from('Newer', true, 2) });
  assert.match(promptFor(newer, older).title, /Newer/);
});

test('an album saved straight from a search keeps its name', () => {
  const { title, description } = promptFor(record());
  assert.equal(title, 'Unmatch "Grand Theft Auto V"?');
  assert.match(description, /stays in your collection under this name/);
});
