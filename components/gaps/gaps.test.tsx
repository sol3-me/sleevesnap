import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SearchResultGroup } from '../../types';
import { ArtistGaps, type ArtistGapsProps } from './ArtistGaps';
import { AskToAdd } from './AskToAdd';

const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const render = (contents: any) => renderToStaticMarkup(<RouterContextProvider router={router}>{contents}</RouterContextProvider>);
const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const album = (title: string): SearchResultGroup => ({
  releaseGroupId: title.toLowerCase(),
  title,
  artist: 'Pink Floyd',
  firstReleaseDate: '1977-01-23',
  releaseGroupUrl: '',
  thumbnailUrl: '/cover.jpg',
});
const row = (props: Partial<ArtistGapsProps> = {}) =>
  render(
    <ArtistGaps
      row={{ id: 'floyd', name: 'Pink Floyd', ownedIds: ['moon'], missing: ['Meddle', 'Animals', 'More', 'Wall', 'Cut'].map(album), total: 6 }}
      drawOwned={(id) => <i>{`[${id}]`}</i>}
      isOwned={() => false}
      isSaving={() => false}
      density="full"
      perRow={4}
      isOpen={false}
      onOpen={() => {}}
      onAsk={() => {}}
      gridClassName=""
      gridTemplateColumns=""
      {...props}
    />,
  );

test("an artist's row has what's owned, then what's missing, then how many more there are", () => {
  const html = row();
  assert.match(words(html), /^Pink Floyd 1 of 6 \[moon\] Meddle .*Animals .*\+3 more$/);
  assert.match(html, /<button[^>]*aria-label="Add Meddle"/);
  assert.match(html, /aria-label="Show 3 more by Pink Floyd"/);
});

test('opening the rest shows them all', () => {
  const html = row({ isOpen: true });
  assert.equal(html.match(/aria-label="Add /g)?.length, 5);
  assert.doesNotMatch(html, /aria-label="Show/);
});

test('an album that is added lights up in the same place, and counts', () => {
  const html = row({ isOwned: ({ title }) => title === 'Meddle' });
  assert.match(words(html), /^Pink Floyd 2 of 6 \[moon\] \[meddle\] Animals/);
  assert.doesNotMatch(html, /Add Meddle/);
});

test('an artist with nothing missing says so', () => {
  assert.match(words(row({ isOwned: () => true })), /^Pink Floyd All of them/);
});

test("an album being saved can't be pressed again", () => {
  assert.match(row({ isSaving: ({ title }) => title === 'Meddle' }), /<button[^>]*aria-label="Add Meddle"[^>]*disabled=""/);
});

test('covers too small for words still say how many more', () => {
  assert.match(words(row({ density: 'cover' })), /\+3$/);
});

test('nothing is added before you say so', () => {
  const html = render(<AskToAdd group={album('Animals')} onAdd={() => {}} onClose={() => {}} />);
  assert.match(html, /role="dialog"/);
  assert.match(words(html), /Add this to your collection\? .*Animals Pink Floyd · 1977 Cancel Add it$/);
});
