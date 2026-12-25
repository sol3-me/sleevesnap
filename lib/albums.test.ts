import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VinylRecord } from '../types';
import { ALBUM_GROUPINGS, albumCoverUrls, albumDetails, AlbumGrouping, AlbumSort, arrangeAlbums, findAlbum, NATURAL_DIRECTION, SortDirection, toAlbums } from './albums.js';

let nextId = 0;
const record = (artist: string, title: string, fields: Partial<VinylRecord> = {}): VinylRecord => ({
  id: `r${nextId++}`,
  artist,
  title,
  dateAdded: 0,
  releaseGroupId: `group-${title}`,
  ...fields,
});
const arranged = (records: VinylRecord[], grouping: AlbumGrouping, sort: AlbumSort, direction: SortDirection = NATURAL_DIRECTION[sort]) =>
  arrangeAlbums(toAlbums(records), grouping, { sort, direction }).map(({ heading, albums }) => [heading, albums.map((a) => a.title)]);

test('several editions show as one album, dated from when it was first added', () => {
  const albums = toAlbums([
    record('Radiohead', 'OK Computer', { id: 'reissue', dateAdded: 20, year: '2017' }),
    record('Radiohead', 'Kid A', { dateAdded: 15 }),
    record('Radiohead', 'OK Computer', { id: 'original', dateAdded: 10, year: '1997' }),
  ]);
  assert.deepEqual(albums.map((a) => [a.title, a.records.length, a.dateAdded]), [['OK Computer', 2, 10], ['Kid A', 1, 15]]);
});

test("an album is named after the album, not after one edition's title", () => {
  const [album] = toAlbums([
    record('Radiohead', 'OK Computer OKNOTOK 1997 2017', { releaseGroupId: 'g', releaseGroupTitle: 'OK Computer' }),
  ]);
  assert.equal(album?.title, 'OK Computer');
});

test('the year is when the album first came out, or the earliest edition when that is unknown', () => {
  assert.equal(toAlbums([record('Fleetwood Mac', 'Rumours', { year: '2011', albumYear: '1977' })])[0]?.year, '1977');
  assert.equal(
    toAlbums([record('Blur', 'Parklife', { year: '2012' }), record('Blur', 'Parklife', { year: '1994' })])[0]?.year,
    '1994',
  );
});

test("the user's own photo is the album's cover when there is one", () => {
  const [album] = toAlbums([record('Blur', 'Parklife'), record('Blur', 'Parklife', { id: 'mine', coverSource: 'user' })]);
  assert.equal(album?.cover.id, 'mine');
});

test("going back to the MusicBrainz cover puts the user's photo last, and choosing the photo puts it first", () => {
  const photo = { coverUrl: '/covers/mine.jpg', thumbnailUrl: 'https://example.com/covers/mine-thumb.jpg', musicBrainzId: 'lp' };
  const official = [
    'https://coverartarchive.org/release-group/group-Parklife/front-500',
    'https://coverartarchive.org/release/lp/front-500',
  ];
  const photos = [photo.coverUrl, photo.thumbnailUrl];
  const urls = (coverSource: 'user' | 'musicbrainz') =>
    albumCoverUrls(toAlbums([record('Blur', 'Parklife', { ...photo, coverSource })])[0]);
  assert.deepEqual(urls('musicbrainz'), [...official, ...photos]);
  assert.deepEqual(urls('user'), [...photos, ...official]);
});

test('records with no album id join the album with the same artist and title, in either order', () => {
  const linked = record('Blur', 'Parklife');
  const unlinked = record('blur ', 'PARKLIFE', { releaseGroupId: undefined });
  for (const records of [[linked, unlinked], [unlinked, linked]]) {
    assert.deepEqual(toAlbums(records).map((a) => [a.id, a.records.length]), [['group-Parklife', 2]]);
  }
});

test('different albums that share a name stay apart', () => {
  const albums = toAlbums([
    record('Weezer', 'Weezer', { releaseGroupId: 'blue' }),
    record('Weezer', 'Weezer', { releaseGroupId: 'green' }),
  ]);
  assert.deepEqual(albums.map((a) => a.id), ['blue', 'green']);
});

test('an album is found by its own id or by any of its records', () => {
  const albums = toAlbums([record('Blur', 'Parklife', { id: 'one' }), record('Blur', 'Parklife', { id: 'two' })]);
  assert.equal(albums.length, 1);
  assert.equal(findAlbum(albums, 'group-Parklife'), albums[0]);
  assert.equal(findAlbum(albums, 'two'), albums[0]);
  assert.equal(findAlbum(albums, 'nope'), undefined);
});

const shelf = [
  record('The Beatles', 'Help!', { dateAdded: 1, albumYear: '1965' }),
  record('Radiohead', 'Kid A', { dateAdded: 4, albumYear: '2000' }),
  record('Björk', 'Post', { dateAdded: 3, albumYear: '1995' }),
  record('Radiohead', 'The Bends', { dateAdded: 2, albumYear: '1995' }),
  record('Unknown', 'Untitled', { dateAdded: 5 }),
];

test('each sort orders the whole collection', () => {
  const titles = (sort: AlbumSort) => arranged(shelf, 'none', sort)[0]?.[1];
  assert.deepEqual(titles('added'), ['Untitled', 'Kid A', 'Post', 'The Bends', 'Help!']);
  assert.deepEqual(titles('title'), ['The Bends', 'Help!', 'Kid A', 'Post', 'Untitled']);
  assert.deepEqual(titles('artist'), ['Help!', 'Post', 'The Bends', 'Kid A', 'Untitled']);
  assert.deepEqual(titles('year'), ['Help!', 'Post', 'The Bends', 'Kid A', 'Untitled']);
});

test('grouping makes headed sections and sorts inside each one', () => {
  assert.deepEqual(arranged(shelf, 'artist', 'title'), [
    ['B', ['Help!', 'Post']],
    ['R', ['The Bends', 'Kid A']],
    ['U', ['Untitled']],
  ]);
  assert.deepEqual(arranged(shelf, 'decade', 'added'), [
    ['1960s', ['Help!']],
    ['1990s', ['Post', 'The Bends']],
    ['2000s', ['Kid A']],
    ['Unknown year', ['Untitled']],
  ]);
});

test('years are only ever grouped by decade', () => {
  assert.deepEqual(Object.keys(ALBUM_GROUPINGS), ['none', 'artist', 'decade']);
});

test('every sort can be turned around, with unknown years still last', () => {
  const titles = (sort: AlbumSort, direction: SortDirection) => arranged(shelf, 'none', sort, direction)[0]?.[1];
  assert.deepEqual(titles('added', 'asc'), ['Help!', 'The Bends', 'Post', 'Kid A', 'Untitled']);
  assert.deepEqual(titles('title', 'desc'), ['Untitled', 'Post', 'Kid A', 'Help!', 'The Bends']);
  assert.deepEqual(titles('artist', 'desc'), ['Untitled', 'The Bends', 'Kid A', 'Post', 'Help!'], "each artist's albums stay in release order");
  assert.deepEqual(titles('year', 'desc'), ['Kid A', 'Post', 'The Bends', 'Help!', 'Untitled']);
});

test('the groups turn around too when they are what is being sorted by', () => {
  const headings = (grouping: AlbumGrouping, sort: AlbumSort) => arranged(shelf, grouping, sort, 'desc').map(([heading]) => heading);
  assert.deepEqual(headings('artist', 'artist'), ['U', 'R', 'B']);
  assert.deepEqual(headings('decade', 'year'), ['2000s', '1990s', '1960s', 'Unknown year']);
  assert.deepEqual(headings('artist', 'title'), ['B', 'R', 'U']);
  assert.deepEqual(headings('decade', 'added'), ['1960s', '1990s', '2000s', 'Unknown year']);
});

test('the sort applies to everything under a letter', () => {
  const mixed = [
    record('Blur', 'Leisure', { dateAdded: 4 }),
    record('Beck', 'Odelay', { dateAdded: 3 }),
    record('Blur', '13', { dateAdded: 2 }),
    record('Beck', 'Guero', { dateAdded: 1 }),
  ];
  assert.deepEqual(arranged(mixed, 'artist', 'added'), [['B', ['Leisure', 'Odelay', '13', 'Guero']]]);
  assert.deepEqual(arranged(mixed, 'artist', 'artist'), [['B', ['Guero', 'Odelay', '13', 'Leisure']]]);
});

test('an empty collection has no sections', () => {
  assert.deepEqual(arranged([], 'none', 'added'), []);
});

test("an album MusicBrainz hasn't been matched to says so", () => {
  const details = (fields: Partial<VinylRecord>) => albumDetails(toAlbums([record('Radiohead', 'OK Computer', fields)])[0]!);
  assert.equal(details({ releaseGroupId: undefined }), 'Not matched yet');
  assert.equal(details({ releaseGroupId: undefined, year: '1997' }), '1997 · Not matched yet');
  assert.equal(details({ year: '1997' }), '1997');
});
