import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchGuesses } from './guessMatcher.js';

const UNMISTAKABLE = 150;
const FAINT = 50;
const NOTHING = 5;
const never = () => new Promise<never>(() => {});
const albums = (ids: string[]) => ids.map((releaseGroupId) => ({ releaseGroupId }));

interface Setup {
  /** Each guess's confidence. */
  guesses: Record<string, number>;
  found: Record<string, string[] | Error | 'never'>;
  similar?: string[];
  covers?: Record<string, number | null | 'never'>;
  searchLimit?: number;
}

async function match({ guesses, found, similar = [], covers = {}, searchLimit = 3 }: Setup) {
  const searched: string[] = [];
  const compared: string[] = [];
  const loosened: string[] = [];
  const result = await matchGuesses({
    guesses: Object.entries(guesses).map(([title, confidence]) => ({ title, confidence })),
    searchLimit,
    search: async ({ title }) => {
      searched.push(title);
      const answer = found[title] ?? [];
      if (answer === 'never') return never();
      if (answer instanceof Error) throw answer;
      return albums(answer);
    },
    searchSimilar: async ({ title }) => {
      loosened.push(title);
      return albums(similar);
    },
    compare: async (id) => {
      compared.push(id);
      const shared = covers[id] ?? null;
      return shared === 'never' ? never() : shared;
    },
  });
  return { result, byTitle: Object.fromEntries(result.map((guess) => [guess.title, guess])), searched, compared, loosened };
}

test('an unmistakable cover ends the scan without waiting for the other guesses', async () => {
  const { byTitle, loosened } = await match({
    guesses: { VI: 0.9, V: 0.4 },
    found: { VI: ['radio', 'album'], V: 'never' },
    covers: { radio: 'never', album: UNMISTAKABLE },
  });
  assert.deepEqual(byTitle.VI.coverMatchIds, ['album']);
  assert.equal(byTitle.VI.validated, true);
  assert.equal(byTitle.V.validated, undefined, 'it was never looked up, which is not the same as not found');
  assert.deepEqual(loosened, []);
});

test('the surest guesses are looked up first, and only so many', async () => {
  const { searched, result } = await match({ guesses: { low: 0.2, high: 0.9, middle: 0.5 }, found: {}, searchLimit: 2 });
  assert.deepEqual(searched, ['high', 'middle']);
  assert.deepEqual(result.map(({ title }) => title), ['low', 'high', 'middle'], 'the order given is kept');
});

test('a faint likeness waits for the other guesses, in case one is clearly closer', async () => {
  const { byTitle } = await match({
    guesses: { Load: 0.9, Reload: 0.3 },
    found: { Load: ['load'], Reload: ['reload'] },
    covers: { load: FAINT, reload: UNMISTAKABLE },
  });
  assert.deepEqual([byTitle.Load.coverMatchIds, byTitle.Reload.coverMatchIds], [[], ['reload']]);
});

test('when no cover matches, similar albums to the surest guess are compared too', async () => {
  const { byTitle, loosened } = await match({
    guesses: { 'GTA V: The Album': 0.95, 'The Music of GTA V': 0.3 },
    found: { 'The Music of GTA V': ['music'] },
    similar: ['music', 'vi'],
    covers: { music: NOTHING, vi: UNMISTAKABLE },
  });
  assert.deepEqual(loosened, ['GTA V: The Album']);
  assert.deepEqual(byTitle['GTA V: The Album'].similarGroups, albums(['music', 'vi']));
  assert.deepEqual(byTitle['GTA V: The Album'].coverMatchIds, ['vi'], 'the guess that led to the album gets the credit');
  assert.deepEqual(byTitle['The Music of GTA V'].coverMatchIds, []);
});

test('no cover is compared twice', async () => {
  const { compared } = await match({ guesses: { a: 0.9, b: 0.5 }, found: { a: ['x', 'y'], b: ['y', 'z'] }, similar: ['x'], covers: { x: NOTHING } });
  assert.deepEqual(compared.sort(), ['x', 'y', 'z']);
});

test("a guess that was found is left alone when there are no covers to doubt it by", async () => {
  const { byTitle, loosened } = await match({ guesses: { a: 0.9 }, found: { a: ['x'] }, covers: { x: null } });
  assert.deepEqual(loosened, []);
  assert.equal(byTitle.a.coverMatchIds, undefined, 'not compared is not the same as not alike');
});

test('a failed search leaves that guess unchecked and the rest going', async () => {
  const { byTitle } = await match({ guesses: { a: 0.9, b: 0.5 }, found: { a: new Error('503'), b: ['y'] }, covers: { y: UNMISTAKABLE } });
  assert.equal(byTitle.a.validated, undefined);
  assert.deepEqual(byTitle.b.coverMatchIds, ['y']);
});
