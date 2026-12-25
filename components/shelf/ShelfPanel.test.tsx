import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import { toAlbums, type Album } from '../../lib/albums';
import { ShelfPanel } from './ShelfPanel';

const [album] = toAlbums([{ id: '1', artist: 'The Cure', title: 'Disintegration', dateAdded: 1 }]);
const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const nothing = () => {};

const panel = (records: { playing?: Album; picked?: Album; held?: Album }) =>
  renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <ShelfPanel
        {...records}
        hasOthers
        onBrowse={nothing}
        onBackToPlayer={nothing}
        onPlay={nothing}
        onPutBack={nothing}
        onLookInside={nothing}
        onCloseSleeve={nothing}
        onEdit={nothing}
      />
    </RouterContextProvider>,
  );

const albumPageLink = /<a [^>]*href="\/albums\/1"[^>]*>.*?Album page/;

test("a record that's out of the shelf links to its album page", () => {
  assert.match(panel({ picked: album }), albumPageLink);
});

test('so does the one on the player, and one with its sleeve open', () => {
  assert.match(panel({ playing: album }), albumPageLink);
  assert.match(panel({ held: album }), albumPageLink);
});

test("there's no album page to go to while the player is empty", () => {
  assert.doesNotMatch(panel({}), /Album page/);
});

const editButton = /<button [^>]*>(?:(?!<\/button>).)*Edit<\/button>/;

test('the record on the player can be edited without opening its sleeve', () => {
  assert.match(panel({ playing: album }), editButton);
});

test('and still can with its sleeve open', () => {
  assert.match(panel({ playing: album, held: album }), editButton);
});

test("there's nothing to edit while the player is empty", () => {
  assert.doesNotMatch(panel({}), editButton);
});
