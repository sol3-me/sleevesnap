import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Album } from '../../lib/albums';
import { DEFAULT_SHELF_SETTINGS, type ShelfSettings } from '../../lib/shelf/settings';

// The decorations are drawn with this, which only browsers have.
Object.assign(globalThis, { Path2D: class {} });
const { RecordShelf } = await import('./RecordShelf');

const nothing = () => {};
const cover = { id: 'one', artist: 'Blur', title: 'Parklife', dateAdded: 0 };
const albums: Album[] = [{ ...cover, cover, records: [cover] }];

const shelfAt = (innerWidth: number, shelf: Partial<ShelfSettings> = {}, isCustomising = false) => {
  Object.assign(globalThis, { window: { innerWidth } });
  return renderToStaticMarkup(
    <RecordShelf
      settings={{ shelf: { ...DEFAULT_SHELF_SETTINGS, show: true, ...shelf }, isLoading: false, change: nothing }}
      albums={albums}
      order={{ sort: 'artist', direction: 'asc' }}
      heading="Collection"
      isCustomising={isCustomising}
      onCustomise={nothing}
      isBrowsing={false}
      onBrowse={nothing}
    >
      {() => null}
    </RecordShelf>,
  );
};
const phone = (shelf?: Partial<ShelfSettings>) => shelfAt(390, shelf);
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const switches = (html: string) =>
  (html.match(/<button[^>]*role="switch".*?<\/button>/g) ?? []).map((button) => [
    text(button).trim(),
    button.match(/aria-checked="(\w+)"/)?.[1],
  ]);

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
});

test('on a phone, the shelf buttons are written out in one menu', () => {
  const html = phone();
  const menu = html.match(/<dialog.*<\/dialog>/)?.[0] ?? '';
  for (const label of ['Dividers', 'Decorations', 'Make the shelf bigger', 'Customise your shelf']) {
    assert.ok(text(menu).includes(label), label);
    assert.ok(!html.replace(menu, '').includes(label), `${label} is only in the menu`);
  }
});

test('on a phone, zooming stays outside the menu', () => {
  const html = phone();
  assert.match(html.replace(/<dialog.*<\/dialog>/, 'MENU'), /aria-label="See the whole bookcase".*Options.*MENU/);
});

test('the menu says whether dividers and decorations are showing', () => {
  assert.deepEqual(switches(phone({ dividers: true, decorations: false })), [
    ['Dividers On', 'true'],
    ['Decorations Off', 'false'],
  ]);
});

test('the menu offers to make a big shelf smaller', () => {
  assert.match(text(phone({ expanded: true })), /Make the shelf smaller/);
});

test('on a wide screen, the buttons keep their icons and hover text', () => {
  const html = shelfAt(1280, { dividers: true, decorations: true, expanded: false });
  assert.doesNotMatch(html, /<dialog|Options/);
  assert.deepEqual(
    [...html.matchAll(/title="([^"]*)"/g)].map(([, title]) => title),
    ['Hide dividers', 'Hide decorations', 'See the whole bookcase', 'Customise your shelf', 'Make the shelf bigger'],
  );
});

test('there is no menu while customising', () => {
  assert.doesNotMatch(shelfAt(390, {}, true), /<dialog|Options/);
});
