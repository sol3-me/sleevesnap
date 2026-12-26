import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listeningLinks } from './listeningLinks.js';

const link = (resource: string, ended = false) => ({ type: 'free streaming', ended, url: { resource } });

// What MusicBrainz has for Gorillaz.
test("finds an artist's pages among their other links", () => {
  assert.deepEqual(
    listeningLinks('artist', [
      link('https://www.deezer.com/artist/1194083'),
      link('https://gorillaz.bandcamp.com/'),
      link('https://open.spotify.com/artist/3AA28KZvwAUcZuOKwyblJQ'),
      link('https://soundcloud.com/gorillaz'),
    ]),
    {
      spotify: 'https://open.spotify.com/artist/3AA28KZvwAUcZuOKwyblJQ',
      bandcamp: 'https://gorillaz.bandcamp.com/',
      soundcloud: 'https://soundcloud.com/gorillaz',
    },
  );
});

test('finds an album, and a single that is only a track', () => {
  assert.deepEqual(
    listeningLinks('album', [
      link('http://open.spotify.com/album/0NvirtaDCaZU5PAW1O5FDE'),
      link('https://kinggizzard.bandcamp.com/album/laminated-denim'),
      link('https://soundcloud.com/someone/sets/an-album'),
    ]),
    {
      spotify: 'https://open.spotify.com/album/0NvirtaDCaZU5PAW1O5FDE',
      bandcamp: 'https://kinggizzard.bandcamp.com/album/laminated-denim',
      soundcloud: 'https://soundcloud.com/someone/sets/an-album',
    },
  );
  assert.deepEqual(listeningLinks('album', [link('https://someone.bandcamp.com/track/a-single')]), {
    bandcamp: 'https://someone.bandcamp.com/track/a-single',
  });
});

test("an album never gets a link to its artist's page, nor an artist one to an album", () => {
  const artist = [link('https://open.spotify.com/artist/abc'), link('https://gorillaz.bandcamp.com/'), link('https://soundcloud.com/gorillaz')];
  const album = [link('https://open.spotify.com/album/abc'), link('https://a.bandcamp.com/album/b'), link('https://soundcloud.com/a/sets/b')];
  assert.deepEqual(listeningLinks('album', artist), {});
  assert.deepEqual(listeningLinks('artist', album), {});
});

test('links that have stopped working, look-alike sites and broken ones are left out', () => {
  assert.deepEqual(
    listeningLinks('album', [
      link('https://open.spotify.com/album/gone', true),
      link('https://open.spotify.com.example.com/album/abc'),
      link('https://notbandcamp.com/album/abc'),
      link('javascript:alert(1)//soundcloud.com/a/b'),
      link('not a link'),
      {},
    ]),
    {},
  );
  assert.deepEqual(listeningLinks('artist', undefined), {});
});

test('when editions differ, the link most of them share wins', () => {
  const deluxe = link('https://open.spotify.com/album/deluxe');
  const standard = link('https://open.spotify.com/album/standard');
  assert.equal(listeningLinks('album', [deluxe, standard, standard]).spotify, 'https://open.spotify.com/album/standard');
});
