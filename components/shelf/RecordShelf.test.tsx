import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import { toAlbums } from '../../lib/albums';
import { DEFAULT_SHELF_SETTINGS } from '../../lib/shelf/settings';

// The decorations are drawn with this, which only browsers have.
Object.assign(globalThis, { Path2D: class {} });
const { RecordShelf } = await import('./RecordShelf');

const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const nothing = () => {};
const record = (id: string) => ({ id, artist: 'The Cure', title: `Album ${id}`, dateAdded: 1 });
const collection = (count: number) => toAlbums(Array.from({ length: count }, (_, index) => record(`${index + 1}`)));

const shelf = ({ playing = null, count = 10, isCustomising = false, isLoading = false, show = true }: { playing?: string | null; count?: number; isCustomising?: boolean; isLoading?: boolean; show?: boolean }) => {
  Object.assign(globalThis, { window: { innerWidth: 390 } });
  return renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <RecordShelf
        settings={{ shelf: { ...DEFAULT_SHELF_SETTINGS, playing, show }, isLoading, change: nothing }}
        albums={collection(count)}
        order={{ sort: 'artist', direction: 'asc' }}
        heading="Collection"
        notice="Got any more?"
        isCustomising={isCustomising}
        onCustomise={nothing}
        isBrowsing={false}
        onBrowse={nothing}
      >
        {() => null}
      </RecordShelf>
    </RouterContextProvider>,
  );
};
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
/** The page above the picture of the shelf, and below it. */
const around = (html: string) => {
  const [above, below] = html.split('<canvas');
  return { above: text(above), below: text(below) };
};

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

test("what's playing is above the shelf, and only there", () => {
  const { above, below } = around(shelf({ playing: '3' }));
  assert.match(above, /Now playing Album 3 The Cure/);
  assert.doesNotMatch(below, /Now playing|Album 3/);
});

test('everything you can do with it is up there too', () => {
  const { above } = around(shelf({ playing: '3' }));
  for (const action of ['Look inside', 'Album page', 'Edit', 'Put it back']) assert.match(above, new RegExp(action), action);
});

test('an empty player says so in the same place, with a way to fill it', () => {
  const { above, below } = around(shelf({}));
  assert.match(above, /Nothing playing/);
  assert.match(above, /Choose a record/);
  assert.doesNotMatch(above, /Album page|Edit|Put it back/);
  assert.doesNotMatch(below, /player is empty/i);
});

test('with too few records for the slider, a button swaps the record', () => {
  assert.match(around(shelf({ playing: '1', count: 3 })).below, /Choose another/);
  assert.doesNotMatch(text(shelf({ playing: '1', count: 10 })), /Choose another/);
  assert.doesNotMatch(text(shelf({ playing: '1', count: 1 })), /Choose another/);
});

test('customising the shelf hides it', () => {
  assert.doesNotMatch(text(shelf({ playing: '3', isCustomising: true })), /Now playing/);
});

test("the picture of the shelf can't be slid along, as the slider below is for that", () => {
  const picture = shelf({}).match(/<div[^>]*aria-label="Your records\.[^>]*>/)?.[0] ?? '';
  assert.doesNotMatch(picture, /swipe|overflow-x-auto|cursor-grab/i);
  // The page still scrolls up and down from there.
  assert.match(picture, /touch-pan-y/);
});

test('the heading stays put as the shelf loads, fills or hides, so a search open in it survives', () => {
  // React only keeps what's inside when every element around it stays the same.
  const wrapping = (html: string) => (html.split('Collection')[0]!.match(/<\w+/g) ?? []).join(' ');
  const whenShown = wrapping(shelf({}));
  assert.equal(wrapping(shelf({ isLoading: true })), whenShown, 'loading');
  assert.equal(wrapping(shelf({ count: 0 })), whenShown, 'empty');
  assert.equal(wrapping(shelf({ show: false })), whenShown, 'hidden');
});

test('a notice goes under the heading, with or without a shelf, but not while customising', () => {
  for (const state of [{}, { show: false }, { count: 0 }]) assert.match(text(shelf(state)), /^ Collection .*Got any more\?/);
  assert.match(around(shelf({})).above, /Collection Got any more\? Nothing playing/);
  assert.doesNotMatch(text(shelf({ isCustomising: true })), /Got any more/);
});
