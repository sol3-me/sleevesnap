import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { HeaderButtons } from './HeaderButtons';

// There's no browser here to measure in, so this checks the rule that keeps the buttons on screen.
test('phones never squeeze the header buttons, as that pushes signing out off the edge', () => {
  const html = renderToStaticMarkup(<HeaderButtons>buttons</HeaderButtons>);
  const classes = html.match(/class="([^"]*)"/)?.[1].split(' ') ?? [];
  assert.ok(classes.includes('shrink-0'), `expected shrink-0 in "${classes.join(' ')}"`);
});
