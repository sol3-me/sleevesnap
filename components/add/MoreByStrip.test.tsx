import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SearchResultGroup } from '../../types';
import { MoreByAlbums, type MoreByAlbumsProps } from './MoreByStrip';

const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const album = (id: string, title: string, year: string): SearchResultGroup => ({
  releaseGroupId: id,
  title,
  artist: 'Pink Floyd',
  firstReleaseDate: `${year}-01-23`,
  releaseGroupUrl: '',
  thumbnailUrl: '/cover.jpg',
});
const strip = (props: Partial<MoreByAlbumsProps> = {}) =>
  renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <MoreByAlbums
        artist={{ id: 'floyd', name: 'Pink Floyd' }}
        albums={[album('animals', 'Animals', '1977'), album('meddle', 'Meddle', '1971')]}
        collection={[]}
        isSaving={() => false}
        onToggle={() => {}}
        onDone={() => {}}
        {...props}
      />
    </RouterContextProvider>,
  );
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('after adding an album, the rest by that artist can be ticked off or sent away', () => {
  const html = strip();
  assert.equal(words(html), 'Got any more by Pink Floyd? Done Animals 1977 Meddle 1971 All albums');
  assert.equal(html.match(/role="checkbox" aria-checked="false"/g)?.length, 2);
  assert.match(html, /<a [^>]*href="\/artists\/floyd\?name=Pink(\+|%20)Floyd[^"]*"[^>]*>All albums/);
});

test('a ticked album stays where it was, so nothing moves under your finger', () => {
  const owned = { id: '1', artist: 'Pink Floyd', title: 'Animals', dateAdded: 1, releaseGroupId: 'animals' };
  assert.match(strip({ collection: [owned] }), /Animals.*aria-checked="true".*Meddle.*aria-checked="false"/);
});

test('a tick shows straight away, while it is still being saved', () => {
  assert.match(strip({ isSaving: ({ title }) => title === 'Animals' }), /Animals.*aria-checked="true".*Meddle.*aria-checked="false"/);
});

test('with nothing left to add, it stays out of the way', () => {
  assert.equal(strip({ albums: [] }), '');
});
