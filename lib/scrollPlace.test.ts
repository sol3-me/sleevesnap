import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scrollPlaceOf } from './scrollPlace';

let visits = 0;
const visit = (pathname: string, search = {}) => ({ pathname, search, href: pathname, state: { __TSR_key: `visit-${visits++}` } });

test('the collection opens where you left it, however you get back to it', () => {
  assert.equal(scrollPlaceOf(visit('/')), scrollPlaceOf(visit('/')));
});

test('every other page starts at the top each time it is opened', () => {
  assert.notEqual(scrollPlaceOf(visit('/albums/1')), scrollPlaceOf(visit('/albums/1')));
});

test('a record that was just added, and customising, start at the top of the collection', () => {
  for (const search of [{ highlight: '1' }, { customise: true }]) {
    assert.notEqual(scrollPlaceOf(visit('/', search)), scrollPlaceOf(visit('/')));
  }
});
