import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listenOptions } from './listeningLinks';

test('a known page says "Listen on", and the rest are searches that say "Find on"', () => {
  assert.deepEqual(listenOptions('album', 'Gorillaz Humanz', { spotify: 'https://open.spotify.com/album/abc' }), [
    { label: 'Listen on Spotify', url: 'https://open.spotify.com/album/abc' },
    { label: 'Find on Bandcamp', url: 'https://bandcamp.com/search?q=Gorillaz%20Humanz&item_type=a' },
  ]);
});

test('SoundCloud only shows when its page is known', () => {
  const labels = (links: object) => listenOptions('artist', 'Gorillaz', links).map(({ label }) => label);
  assert.deepEqual(labels({}), ['Find on Spotify', 'Find on Bandcamp']);
  assert.deepEqual(labels({ soundcloud: 'https://soundcloud.com/gorillaz' }), ['Find on Spotify', 'Find on Bandcamp', 'Listen on SoundCloud']);
});

test('names with slashes and symbols are searched for whole', () => {
  const [spotify, bandcamp] = listenOptions('artist', 'AC/DC & friends?', {});
  assert.equal(spotify.url, 'https://open.spotify.com/search/AC%2FDC%20%26%20friends%3F');
  assert.equal(bandcamp.url, 'https://bandcamp.com/search?q=AC%2FDC%20%26%20friends%3F&item_type=b');
});

test('without a name there is nothing to search for', () => {
  assert.deepEqual(listenOptions('artist', ' ', { bandcamp: 'https://gorillaz.bandcamp.com/' }), [
    { label: 'Listen on Bandcamp', url: 'https://gorillaz.bandcamp.com/' },
  ]);
});
