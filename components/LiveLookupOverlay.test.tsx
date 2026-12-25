import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NOTHING_IN_VIEW } from '../lib/liveLookup';
import type { Corners } from '../lib/sleeveCorners';
import { LiveLookupOverlay, type LiveLookupOverlayProps } from './LiveLookupOverlay';

const corners: Corners = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const album = { id: 'a', title: 'The Game', artist: 'Queen', year: '1980' } as LiveLookupOverlayProps['album'];
const nothing = () => {};
const overlay = (props: Partial<LiveLookupOverlayProps>) =>
  renderToStaticMarkup(
    <LiveLookupOverlay
      view={NOTHING_IN_VIEW}
      square={{ left: 9, top: 109, size: 82 }}
      wasRejected={false}
      missing={0}
      onOpen={nothing}
      onReject={nothing}
      onSearch={nothing}
      {...props}
    />,
  );

test('an owned album is named, in green, with a way to say it is wrong', () => {
  const html = overlay({ view: { corners, albumId: 'a', isStranger: false }, album });
  assert.match(html, /You(&#x27;|')ve got this/);
  assert.match(html, /The Game/);
  assert.match(html, /Queen/);
  assert.match(html, /Not this one/);
  assert.match(html, /<polygon[^>]*green/);
});

test('the outline is drawn where the sleeve is on screen', () => {
  // The searched area is the frame plus the margin around it: 100px wide, starting at 0, 100.
  assert.match(overlay({ view: { corners, albumId: null, isStranger: false } }), /points="0,100 100,100 100,200 0,200"/);
});

test("an unrecognised sleeve never looks owned, and is never said not to be", () => {
  const html = overlay({ view: { corners, albumId: null, isStranger: true } });
  assert.match(html, /[Tt]ake a photo/);
  assert.doesNotMatch(html, /green|got this|don(&#x27;|')t (own|have)|not in your collection/i);
});

test('while covers are still being fetched, it says so', () => {
  assert.match(overlay({ missing: 12 }), /12 albums/);
  assert.match(overlay({ missing: 1 }), /1 album\b/);
  assert.doesNotMatch(overlay({}), /album/);
});

test('after "Not this one", searching by name is offered', () => {
  const html = overlay({ wasRejected: true });
  assert.match(html, /[Ss]earch by name/);
  assert.match(html, /[Tt]ake a photo/);
});

test('before it has an answer, it explains how it works and when to take a photo', () => {
  const idle = overlay({});
  assert.match(idle, /green/);
  assert.match(idle, /If not, take a photo/);
  // One message at a time: the answer takes its place.
  assert.doesNotMatch(overlay({ view: { corners, albumId: null, isStranger: true } }), /If not, take a photo/);
});

test('a match says that a photo still searches as normal', () => {
  const html = overlay({ view: { corners, albumId: 'a', isStranger: false }, album });
  assert.match(html, /Wrong album\? Take a photo to search as normal/);
});
