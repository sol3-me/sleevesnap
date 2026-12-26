import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { CoverChoice, type CoverSource } from './CoverChoice';

const nothing = () => {};
const choice = (value: CoverSource) =>
  renderToStaticMarkup(
    <CoverChoice artwork={['official.jpg']} photoSrc="mine.jpg" value={value} onChoose={nothing} onNoArtwork={nothing} />,
  );
const pressed = (html: string) =>
  [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/g)].map(([, isOn, inside]) => [
    inside.replace(/<[^>]+>/g, ''),
    isOn === 'true',
  ]);

test('the official artwork and the scanned photo are shown side by side', () => {
  assert.match(choice('musicbrainz'), /official\.jpg[^]*mine\.jpg/);
});

test('the one that will be the cover is marked', () => {
  assert.deepEqual(pressed(choice('musicbrainz')), [['Official artwork', true], ['Your photo', false]]);
  assert.deepEqual(pressed(choice('user')), [['Official artwork', false], ['Your photo', true]]);
});

test('it asks the question, and ticks only the chosen cover', () => {
  for (const source of ['musicbrainz', 'user'] as const) {
    const html = choice(source);
    assert.match(html, /Which cover do you want\?/);
    assert.equal(html.match(/<svg/g)?.length, 1);
    assert.match(html, /aria-pressed="true"(?:(?!<\/button>).)*<svg/);
  }
});
