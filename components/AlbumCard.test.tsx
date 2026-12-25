import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import { toAlbums } from '../lib/albums';
import type { CardDensity } from '../lib/collectionGrid';
import { AlbumCard } from './AlbumCard';

const [album] = toAlbums([{ id: '1', artist: 'The Cure', title: 'Disintegration', dateAdded: 1 }]);

const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });

const card = (density: CardDensity, isPlaying: boolean, onShowOnShelf?: () => void) =>
  renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <AlbumCard album={album} density={density} isPlaying={isPlaying} onShowOnShelf={onShowOnShelf} />
    </RouterContextProvider>,
  );

/** What's left to read once the markup is gone. */
const visibleWords = (html: string) => html.replace(/<[^>]*>/g, ' ');

test('only the album on the player says that it is playing', () => {
  assert.match(card('full', true), /aria-label="Now playing"/);
  assert.doesNotMatch(card('full', false), /now playing/i);
});

test('the sticker has words on it only where they are big enough to read', () => {
  assert.match(visibleWords(card('full', true)), /Now\s+playing/);
  for (const density of ['compact', 'small', 'cover'] as const) {
    assert.match(card(density, true), /aria-label="Now playing"/, density);
    assert.doesNotMatch(visibleWords(card(density, true)), /playing/, density);
  }
});

test('pressing a card opens the album, with a separate button to show it on the shelf', () => {
  for (const density of ['full', 'compact', 'small'] as const) {
    const [link, afterLink] = card(density, false, () => {}).split('</a>');
    assert.match(link, /<a [^>]*href="\/albums\/[^"]+"/, density);
    assert.doesNotMatch(link, /<button/, 'a button inside a link would open both');
    assert.match(afterLink, /<button[^>]*aria-label="Show Disintegration on the shelf"/, density);
  }
});

test('a card that is only a cover has no words on it, but still says which album it is', () => {
  const html = card('cover', false);
  assert.doesNotMatch(visibleWords(html), /Disintegration|The Cure/);
  assert.match(html, /<a [^>]*aria-label="Disintegration by The Cure"/);
});

test('pressing a card that is only a cover pulls the record out on the shelf', () => {
  const html = card('cover', false, () => {});
  assert.doesNotMatch(html, /<a /);
  assert.equal(html.match(/<button/g)?.length, 1);
  assert.match(html, /<button[^>]*aria-label="Show Disintegration by The Cure on the shelf"/);
});

test('there is no shelf button while the shelf is hidden', () => {
  assert.doesNotMatch(card('full', false), /<button/);
});
