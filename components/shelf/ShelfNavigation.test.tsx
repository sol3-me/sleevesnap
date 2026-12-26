import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Album } from '../../lib/albums';
import { SpineStrip } from './ShelfNavigation';

const nothing = () => {};
const albums = ['Parklife', 'Blue Lines', 'Dummy'].map((title, index): Album => {
  const cover = { id: `${index}`, artist: 'Someone', title, dateAdded: 0 };
  return { ...cover, cover, records: [cover] };
});
const strip = (place?: number) =>
  renderToStaticMarkup(
    <SpineStrip albums={albums} colours={albums.map(() => '#336699')} tabs={[]} place={place} onGo={nothing} onHold={nothing} />,
  );
const button = (html: string, name: string) => html.match(new RegExp(`<button[^>]*aria-label="${name}"[^>]*>`))?.[0] ?? '';

test('it says what it does before anyone touches it', () => {
  assert.match(strip(), /Slide through your records/);
  assert.match(strip(), /3 records/);
});

test('the handle is there before anyone touches it', () => {
  assert.match(strip(), /data-handle/);
});

test('it says which record is out', () => {
  assert.match(strip(1), /2 of 3/);
  assert.match(strip(1), /aria-valuetext="Blue Lines by Someone, 2 of 3"/);
});

test('an arrow either side moves one record at a time, and stops at the ends', () => {
  const isOff = (place: number | undefined, name: string) => {
    const found = button(strip(place), name);
    assert.ok(found, `${name} is missing`);
    return found.includes('disabled=""');
  };
  assert.deepEqual([isOff(1, 'Previous record'), isOff(1, 'Next record')], [false, false]);
  assert.deepEqual([isOff(0, 'Previous record'), isOff(0, 'Next record')], [true, false]);
  assert.deepEqual([isOff(2, 'Previous record'), isOff(2, 'Next record')], [false, true]);
  // With nothing out, either one pulls out a record.
  assert.deepEqual([isOff(undefined, 'Previous record'), isOff(undefined, 'Next record')], [false, false]);
});
