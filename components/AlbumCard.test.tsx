import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { toAlbums } from '../lib/albums';
import type { CardDensity } from '../lib/collectionGrid';
import { AlbumCard } from './AlbumCard';

const [album] = toAlbums([{ id: '1', artist: 'The Cure', title: 'Disintegration', dateAdded: 1 }]);

const card = (density: CardDensity, isPlaying: boolean) =>
  renderToStaticMarkup(<AlbumCard album={album} density={density} isPlaying={isPlaying} onPick={() => {}} />);

/** What's left to read once the markup is gone. */
const visibleWords = (html: string) => html.replace(/<[^>]*>/g, ' ');

test('only the album on the player says that it is playing', () => {
  assert.match(card('full', true), /aria-label="Now playing"/);
  assert.doesNotMatch(card('full', false), /now playing/i);
});

test('the sticker has words on it only where they are big enough to read', () => {
  assert.match(visibleWords(card('full', true)), /Now\s+playing/);
  for (const density of ['compact', 'small'] as const) {
    assert.match(card(density, true), /aria-label="Now playing"/, density);
    assert.doesNotMatch(visibleWords(card(density, true)), /playing/, density);
  }
});
