import { Jimp } from 'jimp';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { matchingCovers } from './coverMatch.js';

const COVERS = {
  theGame: '75702ddf-a46c-3cac-bace-0a466eb3c37c',
  pabloHoney: 'cd76f76b-ff15-3784-a71d-4da3078a6851',
  // The same band's lettering on two covers.
  load: 'e389b7df-862d-3d91-a612-acca150f6e71',
  reload: '8fd32554-02a7-3788-a761-7012e0e75e55',
};
const cover = (id: string) => ({ id, image: fs.readFileSync(new URL(`../../public/demo-data/art/${id}.jpg`, import.meta.url)) });

/** The cover as someone might snap it: tilted, darker, softer and against a table. */
async function snap(id: string): Promise<Buffer> {
  const sleeve = await Jimp.read(cover(id).image);
  sleeve.resize({ w: 560, h: 560 }).rotate(5).brightness(0.75).blur(1);
  const table = new Jimp({ width: 680, height: 680, color: 0x6b4a2fff });
  table.composite(sleeve, Math.round((680 - sleeve.width) / 2) + 12, Math.round((680 - sleeve.height) / 2));
  return table.getBuffer('image/jpeg', { quality: 70 });
}

test('a photo of a sleeve is matched to its cover among others', async () => {
  const covers = Object.values(COVERS).map(cover);
  for (const id of [COVERS.theGame, COVERS.pabloHoney]) {
    assert.deepEqual(await matchingCovers(await snap(id), covers), [id]);
  }
});

test("a cover sharing the band's lettering doesn't count next to the real one", async () => {
  assert.deepEqual(await matchingCovers(await snap(COVERS.reload), [COVERS.load, COVERS.reload].map(cover)), [COVERS.reload]);
});

test('albums that share a cover all match, as the photo cannot tell them apart', async () => {
  const single = { ...cover(COVERS.theGame), id: 'single' };
  const matches = await matchingCovers(await snap(COVERS.theGame), [single, cover(COVERS.load), cover(COVERS.theGame)]);
  assert.deepEqual(matches, ['single', COVERS.theGame]);
});

test('nothing matches when the right cover is missing, or a picture is blank or broken', async () => {
  const photo = await snap(COVERS.theGame);
  assert.deepEqual(await matchingCovers(photo, [cover(COVERS.pabloHoney)]), []);
  const blank = await new Jimp({ width: 300, height: 300, color: 0xffffffff }).getBuffer('image/jpeg');
  assert.deepEqual(await matchingCovers(blank, [cover(COVERS.theGame)]), []);
  // One bad cover doesn't spoil the others.
  const broken = [{ id: 'broken', image: Buffer.from('not a picture') }, { id: 'blank', image: blank }, cover(COVERS.theGame)];
  assert.deepEqual(await matchingCovers(photo, broken), [COVERS.theGame]);
});
