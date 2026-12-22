import assert from 'node:assert/strict';
import { test } from 'node:test';
import { videoSquare, viewfinderSquare } from './viewfinder.js';

const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.001, `expected ${expected}, got ${actual}`);

test('the viewfinder is a centred square, 82% of the shorter side', () => {
  const square = viewfinderSquare({ width: 400, height: 600 });
  near(square.size, 328);
  near(square.left, 36);
  near(square.top, 136);
});

test('the photo is cropped to exactly what the viewfinder shows', () => {
  // A 1920x1080 video covering a 400x600 box is scaled by 600/1080 and cropped at the sides.
  const square = videoSquare({ width: 400, height: 600 }, { width: 1920, height: 1080 });
  near(square.size, 590.4);
  near(square.left + square.size / 2, 960);
  near(square.top + square.size / 2, 540);
});
