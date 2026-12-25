import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWiderQueries } from './search/sleeveSearch.js';
import { findByCover } from './widerCoverSearch.js';

const albums = (...ids: string[]) => ids.map((releaseGroupId) => ({ releaseGroupId }));

/** Runs the searches given as lists of albums, and says which were run and compared. */
async function find(results: Array<string[] | Error>, looksAlike: string[], seen: string[] = []) {
  const compared: string[][] = [];
  let searched = 0;
  const found = await findByCover({
    searches: results.map((result) => async () => {
      searched++;
      if (result instanceof Error) throw result;
      return albums(...result);
    }),
    seen,
    compare: async (group) => {
      const ids = group.map(({ releaseGroupId }) => releaseGroupId);
      compared.push(ids);
      return ids.filter((id) => looksAlike.includes(id));
    },
  });
  return { found: found.map(({ releaseGroupId }) => releaseGroupId), compared, searched };
}

test('the search widens until a cover matches, then stops', async () => {
  assert.deepEqual(await find([['a'], ['b', 'c'], ['d']], ['c']), { found: ['c'], compared: [['a'], ['b', 'c']], searched: 2 });
});

test('no album is compared twice', async () => {
  const { compared } = await find([['a', 'b'], ['b', 'c'], ['a', 'c']], [], ['a']);
  assert.deepEqual(compared, [['b'], ['c']]);
});

test('one failed search does not stop the wider ones, but if all fail that is an error', async () => {
  assert.deepEqual((await find([new Error('503'), ['b']], ['b'])).found, ['b']);
  await assert.rejects(find([new Error('503'), new Error('503')], []), /503/);
});

test('each search drops something that could be wrong', () => {
  const [close, byArtist, byTitle, ...rest] = buildWiderQueries({ title: 'Rated X', artist: 'Queens of the Stone Age', year: '2013' });
  assert.match(close, /rated/);
  assert.match(close, /queens/);
  assert.match(byArtist, /artist:"queens of the stone age"/);
  assert.doesNotMatch(byArtist, /rated/, 'the title may be wrong');
  assert.match(byTitle, /rated/);
  assert.doesNotMatch(byTitle, /queens/, 'the artist may be wrong');
  assert.deepEqual(rest, []);
});

test('an artist who is nobody in particular is not searched for', () => {
  const queries = buildWiderQueries({ title: 'Now 45', artist: 'Various Artists' });
  assert.equal(queries.length, 1);
  assert.doesNotMatch(queries[0], /various/);
  assert.equal(buildWiderQueries({ artist: 'Queen' }).length, 1, 'an artist is enough to go on');
  assert.deepEqual(buildWiderQueries({}), []);
});
