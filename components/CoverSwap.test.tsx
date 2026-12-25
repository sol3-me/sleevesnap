import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Album } from '../lib/albums';
import { CoverSwap } from './CoverSwap';

const record = { id: 'r', title: 'The Game', artist: 'Queen', coverUrl: 'official.jpg', dateAdded: 1 };
const album: Album = { id: 'a', title: 'The Game', artist: 'Queen', dateAdded: 1, cover: record, records: [record] };

test('the new cover is shown beside the current one before anything is replaced', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <CoverSwap album={album} photo="bmV3" onClose={() => {}} />
    </QueryClientProvider>,
  );
  assert.match(html, /The Game/);
  assert.match(html, /official\.jpg[^]*data:image\/jpeg;base64,bmV3/);
  assert.match(html, /Cancel[^]*Replace/);
});
