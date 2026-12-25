import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import { toAlbums } from '../../lib/albums';
import { ShelfPanel } from './ShelfPanel';

const [album] = toAlbums([{ id: '1', artist: 'The Cure', title: 'Disintegration', dateAdded: 1 }]);
const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const nothing = () => {};

const panel = (isOpen: boolean) =>
  renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <ShelfPanel album={album} isOpen={isOpen} onPlay={nothing} onLookInside={nothing} onCloseSleeve={nothing} onEdit={nothing} />
    </RouterContextProvider>,
  );

const albumPageLink = /<a [^>]*href="\/albums\/1"[^>]*>.*?Album page/;

test("a record that's out of the shelf links to its album page", () => {
  assert.match(panel(false), albumPageLink);
  assert.match(panel(true), albumPageLink);
});

test('it can be put on, with its sleeve open or closed', () => {
  assert.match(panel(false), /Put it on/);
  assert.match(panel(true), /Put it on/);
});

test('its sleeve opens and closes', () => {
  assert.match(panel(false), /Look inside/);
  assert.match(panel(true), /Close the sleeve/);
});
