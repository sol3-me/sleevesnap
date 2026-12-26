import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toAlbums } from '../albums';
import { DEFAULT_SHELF_SETTINGS } from './settings';
import type { ShelfSelection } from './scene';

// ---- Just enough of a browser to run the scene in, with frames and resizes that happen when the test says so

const context: object = new Proxy({}, {
  get: (_, name) => {
    if (name === 'measureText') return () => ({ width: 10 });
    if (name === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
    return () => context;
  },
  set: () => true,
});
const element = () =>
  Object.assign(new EventTarget(), {
    style: {} as Record<string, string>,
    clientWidth: 0,
    scrollLeft: 0,
    getContext: () => context,
    replaceChildren: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  });

let frames: Array<(now: number) => void> = [];
let now = 0;
const drawFrame = () => {
  const due = frames;
  frames = [];
  now += 16;
  for (const draw of due) draw(now);
};
let resized = () => {};

Object.assign(globalThis, {
  Path2D: class {},
  Image: class {},
  window: {
    innerHeight: 900,
    devicePixelRatio: 1,
    location: { href: 'http://localhost/', origin: 'http://localhost' },
    matchMedia: () => ({ matches: false }),
  },
  document: { createElement: element, fonts: { ready: new Promise(() => {}), load: async () => [] } },
  requestAnimationFrame: (draw: (now: number) => void) => frames.push(draw),
  cancelAnimationFrame: () => (frames = []),
  ResizeObserver: class {
    constructor(callback: () => void) {
      resized = callback;
    }
    observe() {}
    disconnect() {}
  },
  IntersectionObserver: class {
    observe() {}
    disconnect() {}
  },
});
const { createShelfScene } = await import('./scene');

test("a record that's just been asked for comes out even if the shelf changes width first", (t) => {
  const albums = toAlbums(['ABBA', 'Blur', 'Cher', 'Devo'].map((artist) => ({ id: artist, artist, title: 'Untitled', dateAdded: 1 })));
  const [stage, canvas, scroller, track] = [element(), element(), element(), element()];
  stage.clientWidth = 1000;
  let selection: ShelfSelection | null = null;
  const nothing = () => {};
  const scene = createShelfScene(
    { stage, canvas, scroller, track } as any,
    {
      onSelect: (next) => (selection = next),
      onMove: nothing,
      onPickUp: nothing,
      onPlay: nothing,
      onEdit: nothing,
      onSwap: nothing,
      onColours: nothing,
    },
  );
  t.after(() => scene.destroy());
  const selected = () => selection?.album.artist;

  scene.update({ albums, dividers: new Map(), settings: DEFAULT_SHELF_SETTINGS, isEditing: false, isInside: false });
  assert.equal(selected(), 'ABBA');

  // The covers below the shelf make the page long enough for a scrollbar, before the next frame.
  scene.goTo(albums[2].id);
  stage.clientWidth = 990;
  drawFrame();
  resized();
  drawFrame();

  assert.equal(selected(), 'Cher');
});
