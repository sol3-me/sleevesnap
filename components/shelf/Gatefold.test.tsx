import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { toAlbums } from '../../lib/albums';
import { Gatefold } from './Gatefold';

const [album] = toAlbums([{ id: '1', artist: 'The Cure', title: 'Disintegration', dateAdded: 1 }]);
const nothing = () => {};

// The sleeve is sized to the window it opens in.
before(() => Object.assign(globalThis, { window: { innerHeight: 561 } }));
after(() => Reflect.deleteProperty(globalThis, 'window'));

const sleeve = (isPlaying: boolean, client = new QueryClient()) =>
  renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <Gatefold
        pressing={album}
        stage={{ clientWidth: 411 } as HTMLElement}
        usualHeight={() => 0}
        phase="open"
        isPlaying={isPlaying}
        isSpinning={false}
        sleeveOnScreen={() => undefined}
        onEdit={nothing}
        onClose={nothing}
        onFolded={nothing}
        onReturned={nothing}
      />
    </QueryClientProvider>,
  );

// On a phone the open sleeve pushes the bar with the other Edit button off the screen.
test('an open sleeve has its own edit button, on the player or off it', () => {
  assert.match(sleeve(true), /<button[^>]*aria-label="Edit this record"/);
  assert.match(sleeve(false), /<button[^>]*aria-label="Edit this record"/);
});

// Without a layer of its own, a heading's z-index lifts it over the front cover while the sleeve is shut.
test('the side headings stay in the layer of their own page, under the front cover', () => {
  const client = new QueryClient();
  client.setQueryData(['record-details', '1'], { songs: [{ disc: 1, number: 'A1', title: 'Plainsong', seconds: 312 }] });
  const [beforeHeading, afterHeading] = sleeve(true, client).split('Side A');
  assert.ok(afterHeading, 'the side heading is shown');
  const page = beforeHeading.match(/<div class="([^"]*overflow-y-auto[^"]*)"/)?.[1] ?? '';
  assert.match(page, /(^| )isolate( |$)/);
});
