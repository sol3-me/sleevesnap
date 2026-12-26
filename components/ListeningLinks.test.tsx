import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ListeningLinks } from './ListeningLinks';

test('each place to listen opens in a new tab', () => {
  const html = renderToStaticMarkup(<ListeningLinks kind="artist" name="Gorillaz" links={{ soundcloud: 'https://soundcloud.com/gorillaz' }} />);
  const words = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.equal(words, 'Find on Spotify Find on Bandcamp Listen on SoundCloud');
  assert.match(html, /href="https:\/\/soundcloud\.com\/gorillaz"/);
  assert.equal(html.match(/target="_blank"/g)?.length, 3);
});

test('nothing shows when there is nowhere to go', () => {
  assert.equal(renderToStaticMarkup(<ListeningLinks kind="artist" name="" links={{}} />), '');
});
