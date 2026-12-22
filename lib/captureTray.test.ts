import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CaptureItem, CaptureStatus, VinylRecord } from '../types.js';
import { addedMessage, groupTray, reviewCount } from './captureTray.js';

const album = (id: string) => ({
  releaseGroupId: id,
  artist: 'Artist',
  title: id,
  releaseGroupUrl: `https://musicbrainz.org/release-group/${id}`,
});
const item = (id: string, status: CaptureStatus, extra: Partial<CaptureItem> = {}): CaptureItem => ({
  id, status, photoUrl: '', createdAt: 0, guesses: [], matchedGroups: [], chosenGroup: null, possibleOwnedId: null, error: null, ...extra,
});
const record = (id: string, releaseGroupId?: string): VinylRecord => ({ id, artist: 'A', title: 'T', dateAdded: 0, releaseGroupId });

const everyStatus = [
  item('ready', 'ready', { chosenGroup: album('new') }),
  item('owned', 'ready', { chosenGroup: album('have') }),
  item('choice', 'needs_choice'),
  item('maybe', 'possibly_owned', { possibleOwnedId: 'rec' }),
  item('unknown', 'unrecognised'),
  item('failed', 'failed'),
  item('waiting', 'waiting_for_scans'),
  item('queued', 'queued'),
  item('identified', 'identified'),
];

test('every photo lands in exactly one section', () => {
  const sections = groupTray(everyStatus, [record('rec', 'have')]);
  assert.deepEqual(
    {
      ready: sections.ready.map((i) => i.id),
      alreadyOwned: sections.alreadyOwned.map((i) => i.id),
      needsChoice: sections.needsChoice.map((i) => i.id),
      maybeOwned: sections.maybeOwned.map((m) => [m.item.id, m.record?.id]),
      notRecognised: sections.notRecognised.map((i) => i.id),
      failed: sections.failed.map((i) => i.id),
      waiting: sections.waiting.map((i) => i.id),
      working: sections.working.map((i) => i.id),
    },
    {
      ready: ['ready'],
      alreadyOwned: ['owned'],
      needsChoice: ['choice'],
      maybeOwned: [['maybe', 'rec']],
      notRecognised: ['unknown'],
      failed: ['failed'],
      waiting: ['waiting'],
      working: ['queued', 'identified'],
    },
  );
});

test('a resembled record that was since removed is still shown', () => {
  const { maybeOwned } = groupTray([item('maybe', 'possibly_owned', { possibleOwnedId: 'gone' })], []);
  assert.equal(maybeOwned.length, 1);
  assert.equal(maybeOwned[0].record, undefined);
});

test('the badge counts what needs the user, not what is still working or paused', () => {
  assert.equal(reviewCount(everyStatus), 6);
  assert.equal(reviewCount([]), 0);
});

test('says what happened after adding', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => String(i));
  const message = (added: number, alreadyOwned: number, skipped: number) =>
    addedMessage({ added: ids(added), alreadyOwned: ids(alreadyOwned), skipped: ids(skipped) });
  assert.equal(message(1, 0, 0), 'Added 1 album.');
  assert.equal(message(40, 1, 0), 'Added 40 albums. 1 was already in your collection.');
  assert.equal(message(0, 2, 0), '2 were already in your collection.');
  assert.equal(message(3, 0, 2), "Added 3 albums. 2 changed and weren't added.");
});
