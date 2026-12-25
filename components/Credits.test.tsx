import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MobileCredits } from './Credits';

// Vite fills this in when it builds the app.
Object.assign(globalThis, { __APP_VERSION__: '1.2.3' });

test('phones show the version, as they have no footer to find it in', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MobileCredits />
    </QueryClientProvider>,
  );
  assert.match(html, /v1\.2\.3/);
});
