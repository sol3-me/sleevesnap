import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Song } from '../types';
import { songLength, toSides } from './songs';

const song = (number: string, disc = 1): Song => ({ number, disc, title: `Song ${number}` });
const headings = (songs: Song[]) => toSides(songs).map(({ heading, songs: own }) => [heading, own.length]);

test('vinyl songs are listed by side', () => {
  assert.deepEqual(headings([song('A1'), song('A2'), song('B1'), song('C1', 2), song('D1', 2)]), [
    ['Side A', 2],
    ['Side B', 1],
    ['Side C', 1],
    ['Side D', 1],
  ]);
});

test('a side with one unnumbered song still has a heading', () => {
  assert.deepEqual(headings([song('A'), song('B')]), [['Side A', 1], ['Side B', 1]]);
});

test('sides that start again on each disc stay apart', () => {
  assert.deepEqual(headings([song('A1'), song('B1'), song('A1', 2)]), [
    ['Disc 1, side A', 1],
    ['Disc 1, side B', 1],
    ['Disc 2, side A', 1],
  ]);
});

test('numbered songs are only split when there is more than one disc', () => {
  assert.deepEqual(headings([song('1'), song('2')]), [['', 2]]);
  assert.deepEqual(headings([song('1'), song('1', 2)]), [['Disc 1', 1], ['Disc 2', 1]]);
});

test('song lengths read like a sleeve', () => {
  assert.equal(songLength(284), '4:44');
  assert.equal(songLength(61), '1:01');
  assert.equal(songLength(3725), '1:02:05');
  assert.equal(songLength(undefined), '');
});
