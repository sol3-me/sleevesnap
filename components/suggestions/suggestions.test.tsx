import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SearchResultGroup, VinylRecord } from '../../types';
import { FinishRow } from './FinishRow';
import { FinishedArtists } from './FinishedArtists';
import { TickCovers } from './TickCovers';

const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const render = (contents: any) => renderToStaticMarkup(<RouterContextProvider router={router}>{contents}</RouterContextProvider>);
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const album = (id: string, title: string): SearchResultGroup => ({
  releaseGroupId: id,
  title,
  artist: 'Pink Floyd',
  firstReleaseDate: '1977-01-23',
  releaseGroupUrl: '',
  thumbnailUrl: '/cover.jpg',
});
const MISSING = [album('animals', 'Animals'), album('meddle', 'Meddle')];
const owned = (id: string, title: string): VinylRecord => ({ id, artist: 'Pink Floyd', title, releaseGroupId: id, dateAdded: 1 });
const finish = (collection: VinylRecord[]) =>
  render(
    <FinishRow
      row={{ id: 'floyd', name: 'Pink Floyd', ownedIds: ['moon'], missing: MISSING, total: 3 }}
      collection={collection}
      isSaving={() => false}
      onToggle={() => {}}
    />,
  );

test('an artist you have started shows how far you are and what is left to tick', () => {
  const html = finish([]);
  assert.equal(words(html), 'Pink Floyd 1 of 3 Animals 1977 Meddle 1977');
  assert.match(html, /href="\/artists\/floyd\?/);
  assert.match(html, /width:33/);
});

test('ticking counts straight away, and finishing says so without the albums going', () => {
  assert.match(words(finish([owned('animals', 'Animals')])), /^Pink Floyd 2 of 3 Animals/);
  assert.match(words(finish([owned('animals', 'Animals'), owned('meddle', 'Meddle')])), /^Pink Floyd All of them Animals 1977 Meddle/);
});

test('suggested albums say who they are by, and can be ticked', () => {
  const html = render(<TickCovers albums={MISSING} collection={[owned('meddle', 'Meddle')]} isSaving={() => false} onToggle={() => {}} />);
  assert.equal(words(html), 'Animals Pink Floyd Meddle Added');
  assert.match(html, /aria-checked="false" aria-label="I have Animals"/);
  assert.match(html, /aria-checked="true" aria-label="I have Meddle"/);
});

test('artists you have finished keep a place, linked to their pages', () => {
  const html = render(<FinishedArtists artists={[{ id: 'floyd', name: 'Pink Floyd' }, { id: 'queen', name: 'Queen' }]} />);
  assert.equal(words(html), 'Finished Pink Floyd Queen');
  assert.match(html, /href="\/artists\/queen\?/);
  assert.equal(render(<FinishedArtists artists={[]} />), '');
});
