import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { TrackList } from './TrackList';

test('each side heading stays in view, covering the songs that scroll under it', () => {
  const html = renderToStaticMarkup(
    <TrackList
      background="rgb(1, 2, 3)"
      songs={[
        { disc: 1, number: 'A1', title: 'Mono' },
        { disc: 1, number: 'B1', title: 'Sunday' },
      ]}
    />,
  );
  const headings = html.match(/<h3[^>]*>[^<]*/g) ?? [];
  assert.deepEqual(headings.map((heading) => heading.split('>')[1]), ['Side A', 'Side B']);
  for (const heading of headings) {
    assert.match(heading, /class="[^"]*\bsticky\b/);
    assert.match(heading, /background-color:rgb\(1, 2, 3\)/);
  }
});
