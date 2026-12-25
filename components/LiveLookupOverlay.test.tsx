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
      onNewCover={nothing}
      {...props}
    />,
  );

test('an owned album is named, in green, with a way to say it is wrong', () => {
  const html = overlay({ view: { corners, albumId: 'a', isStranger: false }, album });
  assert.match(html, /You(&#x27;|')ve got this/);
  assert.match(html, /The Game/);
  assert.match(html, /Queen/);
  assert.match(html, /Not this/);
  assert.match(html, /<polygon[^>]*green/);
});

test('the frame corners turn green only for an owned album', () => {
  const corner = (html: string, colour: string) => html.match(new RegExp(`w-7 h-7 border-${colour}`, 'g'))?.length ?? 0;
  const owned = overlay({ view: { corners, albumId: 'a', isStranger: false }, album });
  assert.deepEqual([corner(owned, 'green-400'), corner(owned, 'vinyl-accent')], [4, 0]);
  const unknown = overlay({ view: { corners, albumId: null, isStranger: true } });
  assert.deepEqual([corner(unknown, 'green-400'), corner(unknown, 'vinyl-accent')], [0, 4]);
});

test('an owned album can be given a new cover photo', () => {
  assert.match(overlay({ view: { corners, albumId: 'a', isStranger: false }, album }), /New cover photo/);
  assert.doesNotMatch(overlay({}), /New cover photo/);
});

test('the outline is drawn where the sleeve is on screen', () => {
  // The searched area is the frame plus the margin around it: 100px wide, starting at 0, 100.
  assert.match(overlay({ view: { corners, albumId: null, isStranger: false } }), /points="0,100 100,100 100,200 0,200"/);
});

test("an unrecognised sleeve never looks owned, and is never said not to be", () => {
  const html = overlay({ view: { corners, albumId: null, isStranger: true } });
  assert.match(html, /Not recognised\. Snap to look it up/);
  assert.doesNotMatch(html, /green|got this|don(&#x27;|')t (own|have)|not in your collection/i);
});

test('while covers are still being fetched, it says so', () => {
  assert.match(overlay({ missing: 12 }), /Getting 12 covers ready/);
  assert.match(overlay({ missing: 1 }), /Getting 1 cover ready/);
  assert.doesNotMatch(overlay({}), /ready/);
});

test('there is only ever one short instruction, and none beside an answer', () => {
  assert.match(overlay({}), /Line up a sleeve\. Green means it(&#x27;|')s yours\./);
  assert.match(overlay({ wasRejected: true }), /Snap to look it up/);
  assert.doesNotMatch(overlay({ wasRejected: true }), /Line up/);
  assert.doesNotMatch(overlay({ view: { corners, albumId: 'a', isStranger: false }, album }), /Line up|Snap/);
});
