import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CardDensity } from '../../lib/collectionGrid';
import type { SearchResultGroup, VinylRecord } from '../../types';
import { AddSearchResults, type AddSearchResultsProps } from './AddSearch';
import { AddSheet } from './AddSheet';
import { AddTile } from './AddTile';
import { CollectionHeading } from './CollectionHeading';

const nothing = () => {};
const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const render = (contents: any) => renderToStaticMarkup(<RouterContextProvider router={router}>{contents}</RouterContextProvider>);
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('there are three ways to add a record', () => {
  const html = render(<AddSheet onClose={nothing} />);
  assert.match(html, /<a [^>]*href="\/scan"[^>]*>.*?Scan a sleeve/);
  assert.match(html, /<a [^>]*href="\/discover"[^>]*>.*?Search by name/);
  assert.match(html, /<a [^>]*href="\/scan\?mode=many"[^>]*>.*?Add many/);
});

test('the collection says how many albums it has, beside a search and an add button', () => {
  const html = render(<CollectionHeading albumCount={48} onAdd={nothing} />);
  assert.match(words(html), /^Collection 48 albums/);
  assert.match(html, /<button[^>]*aria-label="Search for an album to add"/);
  assert.match(words(html), /Add records/);
  assert.match(words(render(<CollectionHeading albumCount={1} onAdd={nothing} />)), /^Collection 1 album /);
});

test('the search stays out of the way until it is asked for', () => {
  assert.doesNotMatch(render(<CollectionHeading albumCount={48} onAdd={nothing} />), /<input/);
});

const tile = (density: CardDensity) => render(<AddTile density={density} onAdd={nothing} />);

test('the tile after the covers only has words when the covers do', () => {
  for (const density of ['full', 'compact', 'small'] as const) assert.match(words(tile(density)), /Got more\?/, density);
  assert.equal(words(tile('cover')), '');
  for (const density of ['full', 'compact', 'small', 'cover'] as const) assert.match(tile(density), /aria-label="Add another record"/, density);
});

const animals: SearchResultGroup = {
  releaseGroupId: 'animals',
  title: 'Animals',
  artist: 'Pink Floyd',
  firstReleaseDate: '1977-01-21',
  releaseGroupUrl: 'https://musicbrainz.org/release-group/animals',
};
const results = (props: Partial<AddSearchResultsProps>) =>
  render(<AddSearchResults text="animals" groups={[animals]} state="done" collection={[]} isSaving={() => false} onToggle={nothing} {...props} />);

test('a found album can be ticked where it is', () => {
  const html = results({});
  assert.match(words(html), /Animals Pink Floyd · 1977/);
  assert.match(html, /role="checkbox" aria-checked="false" aria-label="I have Animals"/);
});

test('an album added with a tick can be unticked', () => {
  const ticked: VinylRecord = { id: '1', artist: 'Pink Floyd', title: 'Animals', releaseGroupId: 'animals', dateAdded: 1 };
  assert.match(results({ collection: [ticked] }), /role="checkbox" aria-checked="true"/);
});

test('an album with an edition, notes or photo saved is linked to, so a tap here can not remove it', () => {
  const owned: VinylRecord = { id: '1', artist: 'Pink Floyd', title: 'Animals', releaseGroupId: 'animals', musicBrainzId: 'uk-1977', dateAdded: 1 };
  const html = results({ collection: [owned] });
  assert.doesNotMatch(html, /role="checkbox"/);
  assert.match(html, /<a [^>]*href="\/albums\/animals"[^>]*>Owned<\/a>/);
});

test('typing exactly an artist offers all of their albums', () => {
  assert.match(words(results({ text: ' pink floyd ' })), /All albums by Pink Floyd/);
  assert.doesNotMatch(words(results({ text: 'pink' })), /All albums by/);
});

test('it says when it is looking, found nothing or failed, and always leads to the full search', () => {
  assert.match(words(results({ groups: [], state: 'waiting' })), /Looking/);
  assert.match(words(results({ groups: [] })), /Nothing found/);
  assert.match(words(results({ groups: [], state: 'failed' })), /Couldn't search|Couldn&#x27;t search/);
  assert.match(results({ groups: [] }), /<a [^>]*href="\/discover\?q=animals"/);
});
