import assert from 'node:assert/strict';
import { test } from 'node:test';
import { zoomFrom } from './zoom';

test('zooming in goes to the player, and never pulls out a record', () => {
  const { to, label } = zoomFrom('bookcase');
  assert.equal(to, 'player');
  assert.match(label, /player/);
});

test('zooming out from the player shows the whole bookcase, so the two undo each other', () => {
  assert.equal(zoomFrom('player').to, 'bookcase');
  assert.equal(zoomFrom(zoomFrom('player').to as 'bookcase').to, 'player');
});
