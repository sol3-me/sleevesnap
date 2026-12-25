import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CardSize } from '../lib/collectionGrid';
import { CoverSizeButtons } from './CoverSizeButtons';

const buttons = (size: CardSize) => {
  const html = renderToStaticMarkup(<CoverSizeButtons size={size} onChange={() => {}} />);
  const button = (label: string) => html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>`))?.[0] ?? '';
  return { html, smaller: button('Smaller covers'), bigger: button('Bigger covers') };
};

test('the covers can be made smaller or bigger, without naming a size', () => {
  const { html, smaller, bigger } = buttons('M');
  assert.match(smaller, /<button/);
  assert.match(bigger, /<button/);
  assert.doesNotMatch(smaller + bigger, / disabled=/);
  assert.equal(html.replace(/<[^>]*>/g, '').trim(), '');
});

test('there is no going past the smallest or biggest size', () => {
  assert.match(buttons('XXS').smaller, / disabled=/);
  assert.doesNotMatch(buttons('XXS').bigger, / disabled=/);
  assert.match(buttons('L').bigger, / disabled=/);
  assert.doesNotMatch(buttons('L').smaller, / disabled=/);
});
