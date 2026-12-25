import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { Footer } from './Credits';

// Vite fills this in when it builds the app.
Object.assign(globalThis, { __APP_VERSION__: '1.2.3' });

test('phones show the version in the footer, as well as larger screens', () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <Footer />
    </QueryClientProvider>,
  );
  assert.match(html, /v1\.2\.3/);
  const footerClasses = html.match(/<footer class="([^"]*)"/)?.[1].split(' ') ?? [];
  assert.ok(!footerClasses.includes('hidden'), 'expected the footer to show at every width');
});
