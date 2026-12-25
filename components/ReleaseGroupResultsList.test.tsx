import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from '@tanstack/react-router';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SearchResultGroup } from '../types';
import { ReleaseGroupResultsList } from './ReleaseGroupResultsList';

const group: SearchResultGroup = {
  releaseGroupId: 'group-1',
  title: 'Greatest Hits',
  artist: 'The Smashing Pumpkins',
  primaryType: 'Album',
  releaseGroupUrl: 'https://musicbrainz.org/release-group/group-1',
};

const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
const nothing = () => {};

const list = (ownedAlbumId: string | undefined, action: object = { onQuickAdd: nothing }) =>
  renderToStaticMarkup(
    <RouterContextProvider router={router}>
      <ReleaseGroupResultsList
        groups={[group]}
        groupReleases={{}}
        expandedGroups={{}}
        loadingGroupIds={{}}
        onToggleGroup={nothing}
        onReleaseAction={nothing}
        ownedAlbumId={() => ownedAlbumId}
        {...action}
      />
    </RouterContextProvider>,
  );

test('an album you own links to your copy instead of offering to add it again', () => {
  const html = list('album-1');
  assert.doesNotMatch(html, /Add to Collection/);
  assert.match(html, /<a [^>]*href="\/albums\/album-1"[^>]*>View your copy<\/a>/);
  assert.match(html, />Owned</);
});

test('an album you own still lists its other editions', () => {
  assert.match(list('album-1'), /See releases &amp; variants/);
});

test("an album you don't own can be added", () => {
  const html = list(undefined);
  assert.match(html, /<button[^>]*>Add to Collection<\/button>/);
  assert.doesNotMatch(html, /View your copy|>Owned</);
});

test("a screen's own album action is only for albums you don't own", () => {
  const action = { renderGroupAction: () => <button type="button">Use this</button> };
  assert.match(list(undefined, action), /Use this/);
  assert.doesNotMatch(list('album-1', action), /Use this/);
  assert.match(list('album-1', action), /View your copy/);
});
