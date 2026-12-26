import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestKnownByArtist } from './bestKnown.js';

const album = (title: string, count: number, ...artistIds: string[]) => ({ title, count, 'artist-credit': artistIds.map((id) => ({ artist: { id } })) });

test("each artist's best-known albums are the ones with the most editions", () => {
  const found = bestKnownByArtist(
    [album('Pablo Honey', 36, 'radiohead'), album('OK Computer', 39, 'radiohead'), album('Amnesiac', 23, 'radiohead'), album('Closer', 26, 'joy-division')],
    ['joy-division', 'radiohead', 'unheard-of'],
    2,
  );
  assert.deepEqual([...found].map(([id, albums]) => [id, albums.map(({ title }) => title)]), [
    ['joy-division', ['Closer']],
    ['radiohead', ['OK Computer', 'Pablo Honey']],
    ['unheard-of', []],
  ]);
});

test('an album made with someone else only counts for the artist it is credited to first', () => {
  const found = bestKnownByArtist([album('Lulu', 8, 'lou-reed', 'metallica')], ['metallica'], 3);
  assert.deepEqual(found.get('metallica'), []);
});
