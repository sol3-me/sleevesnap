import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Corners, findSleeveCorners, Pixels } from './sleeveCorners.js';
import { straighten } from './straighten.js';

const SIZE = 224;
const FRAME_SHARE = 0.82;
type Colour = [number, number, number];

const TABLE: Colour = [60, 62, 70];
const ART: Colour[] = [
  [200, 60, 50],
  [230, 200, 90],
  [40, 120, 160],
  [225, 225, 215],
];

function photo(colourAt: (x: number, y: number) => Colour): Pixels {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) data.set([...colourAt(x, y), 255], (y * SIZE + x) * 4);
  }
  return { width: SIZE, height: SIZE, data };
}

/** Which quarter of the sleeve a point is in, or null when it's off the sleeve. */
function quarter([tl, tr, br, bl]: Corners, x: number, y: number): number | null {
  const side = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
  if (side(tl, tr) < 0 || side(tr, br) < 0 || side(br, bl) < 0 || side(bl, tl) < 0) return null;
  const middle = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const right = side(middle(tl, tr), middle(bl, br)) < 0;
  const below = side(middle(tl, bl), middle(tr, br)) > 0;
  return (below ? 2 : 0) + (right ? 1 : 0);
}

const sleevePhoto = (corners: Corners) =>
  photo((x, y) => {
    const part = quarter(corners, x, y);
    return part === null ? TABLE : ART[part]!;
  });

const TURNED: Corners = [{ x: 34, y: 24 }, { x: 197, y: 35 }, { x: 186, y: 198 }, { x: 23, y: 187 }];
// Leaning away from the camera: the top edge is further off, so it looks shorter.
const LEANING: Corners = [{ x: 39, y: 38 }, { x: 185, y: 38 }, { x: 201, y: 194 }, { x: 23, y: 194 }];

for (const [name, corners] of [['turned', TURNED], ['leaning', LEANING]] as const) {
  test(`finds the corners of a ${name} sleeve`, () => {
    const found = findSleeveCorners(sleevePhoto(corners), FRAME_SHARE);
    assert.ok(found, 'no sleeve found');
    found.forEach((corner, i) => {
      const off = Math.hypot(corner.x - corners[i]!.x, corner.y - corners[i]!.y);
      assert.ok(off < SIZE * 0.03, `corner ${i} is ${off.toFixed(1)}px out`);
    });
  });
}

test('leaves the photo alone when there is no clear sleeve', () => {
  assert.equal(findSleeveCorners(photo(() => TABLE), FRAME_SHARE), null);
  // Stripes fill the frame: plenty of edges, but none of them is where a sleeve ends.
  assert.equal(findSleeveCorners(photo((x) => (x % 20 < 10 ? ART[0]! : ART[3]!)), FRAME_SHARE), null);
});

test('straightening turns the slanted sleeve into a square with nothing around it', () => {
  const size = 100;
  const square = straighten(sleevePhoto(LEANING), LEANING, size);
  assert.deepEqual([square.width, square.height], [size, size]);
  const at = (x: number, y: number) => Array.from(square.data.slice((y * size + x) * 4, (y * size + x) * 4 + 4));
  assert.deepEqual(
    [at(4, 4), at(95, 4), at(4, 95), at(95, 95)],
    ART.map((colour) => [...colour, 255]),
  );
});
