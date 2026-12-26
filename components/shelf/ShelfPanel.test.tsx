import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import { toAlbums } from '../../lib/albums';
import { ShelfPanel } from './ShelfPanel';

const [album] = toAlbums([{ id: '1', artist: 'The Cure', title: 'Disintegration', dateAdded: 1, coverUrl: '/cover.jpg' }]);
const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const nothing = () => {};

const panel = (isOpen: boolean) =>
  renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <ShelfPanel
        album={album}
        isOpen={isOpen}
        coverOnShelf={() => undefined}
        isSliderHeld={() => false}
        onPlay={nothing}
        onLookInside={nothing}
        onCloseSleeve={nothing}
        onEdit={nothing}
      />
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

test('an empty sleeve keeps the place of its cover until that drops in', () => {
  const [emptySleeve, cover] = [panel(false).indexOf('data-empty-sleeve'), panel(false).indexOf('<img')];
  assert.ok(emptySleeve >= 0, 'has an empty sleeve');
  assert.ok(cover > emptySleeve, 'with the cover on top of it');
});

test('the cover is hidden until it drops, unless motion is turned off', () => {
  const [, classes] = panel(false).match(/<span data-cover="true" class="([^"]*)"/) ?? [];
  assert.match(classes ?? '', /(^| )motion-safe:opacity-0( |$)/);
  assert.doesNotMatch(classes ?? '', /(^| )opacity-0( |$)/);
});
