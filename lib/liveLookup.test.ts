import { Jimp } from 'jimp';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { before, test } from 'node:test';
import { toSwatch } from '../server/services/swatch.js';
import { fingerprintOf, fingerprintOfSwatch, likeness } from './coverFingerprint.js';
import { follow, KnownCover, lookAt, NOTHING_IN_VIEW } from './liveLookup.js';
import { Corners, perspectiveOf, Pixels } from './sleeveCorners.js';

const ART = new URL('../public/demo-data/art/', import.meta.url);
const VIEW = 224;
/** Turned, leaning back and off centre, as sleeves are when held up to a phone. */
const POSES: Corners[] = [
  [{ x: 34, y: 24 }, { x: 197, y: 35 }, { x: 186, y: 198 }, { x: 23, y: 187 }],
  [{ x: 39, y: 38 }, { x: 185, y: 38 }, { x: 201, y: 194 }, { x: 23, y: 194 }],
];

let covers: Array<{ id: string; art: Pixels }>;

before(async () => {
  const files = fs.readdirSync(ART).filter((name) => name.endsWith('.jpg')).sort();
  // Spread over the whole set, as neighbours in it can be singles sharing their album's cover.
  const chosen = files.filter((_, i) => i % 24 === 0);
  covers = await Promise.all(
    chosen.map(async (name) => {
      const { bitmap } = await Jimp.fromBuffer(fs.readFileSync(new URL(name, ART)));
      return { id: name, art: { width: bitmap.width, height: bitmap.height, data: new Uint8ClampedArray(bitmap.data) } };
    }),
  );
});

/** What the camera sees: the sleeve at an angle in warm, uneven light, against a table. */
function cameraView(art: Pixels, corners: Corners): Pixels {
  const data = new Uint8ClampedArray(VIEW * VIEW * 4);
  for (let i = 0; i < VIEW * VIEW; i++) data.set([96, 72, 50, 255], i * 4);
  const [a, b, , d] = corners;
  const [g, h] = perspectiveOf(corners);
  const steps = VIEW * 2;
  for (let row = 0; row < steps; row++) {
    for (let column = 0; column < steps; column++) {
      const [u, v] = [(column + 0.5) / steps, (row + 0.5) / steps];
      const depth = g * u + h * v + 1;
      const x = Math.round(((b.x - a.x + g * b.x) * u + (d.x - a.x + h * d.x) * v + a.x) / depth);
      const y = Math.round(((b.y - a.y + g * b.y) * u + (d.y - a.y + h * d.y) * v + a.y) / depth);
      const from = (Math.floor(v * art.height) * art.width + Math.floor(u * art.width)) * 4;
      const light = 0.55 + 0.4 * u;
      data.set([art.data[from]! * light * 1.1, art.data[from + 1]! * light, art.data[from + 2]! * light * 0.85], (y * VIEW + x) * 4);
    }
  }
  return { width: VIEW, height: VIEW, data };
}

const known = (from: typeof covers): KnownCover[] => from.map(({ id, art }) => ({ recordId: id, fingerprint: fingerprintOf(art) }));

test('owned sleeves are recognised at an angle and in poor light', () => {
  const collection = known(covers);
  let outlined = 0;
  let recognised = 0;
  for (const { id, art } of covers) {
    for (const pose of POSES) {
      const { corners, recordId } = lookAt(cameraView(art, pose), collection);
      if (!corners) continue;
      outlined++;
      assert.ok(recordId === null || recordId === id, `${id} was taken for ${recordId}`);
      if (recordId === id) recognised++;
    }
  }
  assert.ok(outlined > covers.length, `only ${outlined} of ${covers.length * 2} sleeves were outlined`);
  assert.ok(recognised / outlined > 0.95, `only ${recognised} of ${outlined} outlined sleeves were recognised`);
});

test('a sleeve that is not owned is never called owned', () => {
  const owned = known(covers.filter((_, i) => i % 2 === 0));
  let outlined = 0;
  for (const { id, art } of covers.filter((_, i) => i % 2 === 1)) {
    for (const pose of POSES) {
      const { corners, recordId } = lookAt(cameraView(art, pose), owned);
      if (corners) outlined++;
      assert.equal(recordId, null, `${id} was taken for ${recordId}`);
    }
  }
  assert.ok(outlined > 10, `only ${outlined} sleeves were outlined, too few to tell`);
});

test('nothing is recognised without a sleeve in view, or without a collection', () => {
  const table = { width: VIEW, height: VIEW, data: new Uint8ClampedArray(VIEW * VIEW * 4).fill(90) };
  assert.deepEqual(lookAt(table, known(covers)), { corners: null, recordId: null });
  assert.equal(covers.slice(0, 5).some(({ art }) => lookAt(cameraView(art, POSES[0]!), []).recordId !== null), false);
});

test("the server's small swatch of a cover gives the same fingerprint as the cover itself", async () => {
  for (const { id, art } of covers.slice(0, 10)) {
    const swatch = (await toSwatch(fs.readFileSync(new URL(id, ART)))).toString('base64');
    const direct = fingerprintOf(art);
    // Compared with itself, a plain cover scores below 1 on purpose.
    const alike = likeness(fingerprintOfSwatch(swatch), direct) / likeness(direct, direct);
    assert.ok(alike > 0.99, `${id} is only ${alike.toFixed(2)} alike`);
  }
});

const CORNERS = POSES[0]!;
const seen = (albumId: string | null) => ({ corners: CORNERS, albumId });
const LOST = { corners: null, albumId: null };
const watch = (sightings: Array<Parameters<typeof follow>[1]>, from = NOTHING_IN_VIEW) => sightings.reduce<typeof NOTHING_IN_VIEW>(follow, from);

test('an album is only shown once it has been recognised twice', () => {
  assert.equal(watch([seen('a')]).albumId, null);
  assert.equal(watch([seen('a'), seen('b')]).albumId, null);
  assert.equal(watch([seen('a'), seen('a')]).albumId, 'a');
  assert.equal(watch([seen('a'), LOST, seen('a')]).albumId, 'a');
});

test("losing the sleeve's outline for a moment doesn't make the answer flicker", () => {
  const found = watch([seen('a'), seen('a')]);
  assert.equal(watch([LOST, LOST], found).albumId, 'a');
  assert.ok(watch([LOST], found).corners);
  assert.equal(watch([LOST, LOST, LOST], found).corners, null);
  assert.deepEqual(watch(Array(10).fill(LOST), found), NOTHING_IN_VIEW);
});

test("the answer goes as soon as it's clear that a different sleeve is in view", () => {
  const found = watch([seen('a'), seen('a')]);
  assert.equal(watch([seen(null)], found).albumId, 'a');
  assert.equal(watch([seen(null), seen(null)], found).albumId, null);
  assert.equal(watch([seen('b'), seen('b')], found).albumId, 'b');
});

test('a sleeve is a stranger only after a good look at it', () => {
  assert.equal(watch([seen(null), seen(null)]).isStranger, false);
  const stranger = watch(Array(5).fill(seen(null)));
  assert.equal(stranger.isStranger, true);
  assert.equal(watch([seen('a'), seen('a')], stranger).isStranger, false);
  assert.equal(watch(Array(10).fill(LOST), stranger).isStranger, false);
});
