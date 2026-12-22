import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findConfidentMatch, type CaptureGroup } from './matchAlbum.js';

const group = (id: string, artist: string, title: string, primaryType = 'Album'): CaptureGroup => ({
  releaseGroupId: id,
  artist,
  title,
  primaryType,
  releaseGroupUrl: `https://musicbrainz.org/release-group/${id}`,
});

const guess = (artist: string, title: string, confidence = 0.95) => ({ artist, title, confidence });

test('accepts a confident guess that MusicBrainz agrees with', () => {
  const match = findConfidentMatch(guess('Queens of the Stone Age', 'Rated R'), [
    group('other', 'Queens of the Stone Age', 'Rated X'),
    group('right', 'Queens of the Stone Age', 'Rated R'),
  ]);
  assert.equal(match?.releaseGroupId, 'right');
});

test('ignores case, punctuation, accents, "&" and a leading "The"', () => {
  const pairs: Array<[string, string, string, string]> = [
    ['BEATLES', 'abbey road', 'The Beatles', 'Abbey Road'],
    ['ACDC', 'Back In Black', 'AC/DC', 'Back in Black'],
    ['Bjork', 'Debut', 'Björk', 'Debut'],
    ['Simon and Garfunkel', 'Bookends', 'Simon & Garfunkel', 'Bookends'],
    ['Fleetwood Mac', "Rumours'", 'Fleetwood Mac', 'Rumours'],
  ];
  for (const [artist, title, mbArtist, mbTitle] of pairs) {
    assert.equal(
      findConfidentMatch(guess(artist, title), [group('g', mbArtist, mbTitle)])?.releaseGroupId,
      'g',
      `${artist} - ${title}`,
    );
  }
});

test('confidence decides at exactly 0.85', () => {
  const groups = [group('g', 'Nirvana', 'Nevermind')];
  assert.equal(findConfidentMatch(guess('Nirvana', 'Nevermind', 0.85), groups)?.releaseGroupId, 'g');
  assert.equal(findConfidentMatch(guess('Nirvana', 'Nevermind', 0.84), groups), null);
});

test('never accepts a near miss', () => {
  const sure = (artist: string, title: string, g: CaptureGroup) => findConfidentMatch(guess(artist, title), [g]);
  // Proves the matcher is live, so the nulls below mean "rejected".
  assert.ok(sure('Nirvana', 'Nevermind', group('g', 'Nirvana', 'Nevermind')));
  assert.equal(sure('Nirvana', 'Nevermind', group('g', 'Nirvana', 'Nevermind Live')), null);
  assert.equal(sure('Nirvana', 'Nevermind', group('g', 'Various Artists', 'Nevermind')), null);
});

test('two albums with the same name need a person to choose', () => {
  const albums = [group('blue', 'Weezer', 'Weezer'), group('green', 'Weezer', 'Weezer')];
  assert.equal(findConfidentMatch(guess('Weezer', 'Weezer'), albums.slice(0, 1))?.releaseGroupId, 'blue');
  assert.equal(findConfidentMatch(guess('Weezer', 'Weezer'), albums), null);
});

test('an album beats a single of the same name, but not an EP', () => {
  const single = group('single', 'Michael Jackson', 'Thriller', 'Single');
  const album = group('album', 'Michael Jackson', 'Thriller');
  const ep = group('ep', 'Michael Jackson', 'Thriller', 'EP');
  assert.equal(findConfidentMatch(guess('Michael Jackson', 'Thriller'), [single, album])?.releaseGroupId, 'album');
  assert.equal(findConfidentMatch(guess('Michael Jackson', 'Thriller'), [album, ep]), null);
});

test('titles made only of symbols are never treated as equal', () => {
  assert.ok(findConfidentMatch(guess('Sigur Rós', 'Kveikur'), [group('k', 'Sigur Rós', 'Kveikur')]));
  assert.equal(findConfidentMatch(guess('Sigur Rós', '()'), [group('g', 'Sigur Rós', '***')]), null);
});
