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

const sleeve = (isPlaying: boolean) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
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
