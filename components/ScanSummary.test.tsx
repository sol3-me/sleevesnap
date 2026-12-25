import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ScanSummary } from './ScanSummary';

const top = {
  releaseGroupId: 'deaf',
  title: 'Songs for the Deaf',
  artist: 'Queens of the Stone Age',
  firstReleaseDate: '2002-08-27',
  releaseGroupUrl: '',
  thumbnailUrl: 'official.jpg',
};
const guess = { title: 'Rated R', artist: 'Queens of the Stone Age', confidence: 0.95, validated: false };
const summary = (props: Partial<ComponentProps<typeof ScanSummary>>) =>
  renderToStaticMarkup(
    <ScanSummary photoSrc="mine.jpg" isCoverMatch={false} from="best guess" fallback="Couldn't identify this record." {...props} />,
  );

test("an album with the photo's cover is shown as a match, with its official cover", () => {
  const html = summary({ top, isCoverMatch: true });
  assert.match(html, /Cover match/);
  assert.match(html, /official\.jpg/);
  assert.match(html, /Songs for the Deaf/);
  assert.match(html, /green/);
  assert.doesNotMatch(html, /best guess/);
});

test("the user's own photo always says that it's theirs", () => {
  for (const props of [{ top, isCoverMatch: true }, { top }, { guess }, {}]) {
    assert.match(summary(props), /mine\.jpg[^]*Your photo/);
  }
  assert.doesNotMatch(summary({ top, photoSrc: undefined }), /Your photo/);
});

test('an album found only by name is called a guess, and never looks confirmed', () => {
  const html = summary({ top });
  assert.match(html, /AI(&#x27;|')s best guess/);
  assert.doesNotMatch(html, /Cover match|green/);
});

test("the user's own search isn't put down to the AI", () => {
  assert.doesNotMatch(summary({ top, from: 'search' }), /AI/);
});

test("another of the AI's guesses isn't called its best", () => {
  const html = summary({ top, from: 'other guess' });
  assert.match(html, /AI/);
  assert.doesNotMatch(html, /best guess/);
});

test('without results, the guess is shown, and without a guess, what to do', () => {
  assert.match(summary({ guess }), /AI(&#x27;|')s best guess[^]*Rated R/);
  assert.match(summary({}), /identify this record/);
});
