import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Album } from '../lib/albums';
import type { VinylLook } from '../types';
import { RecordEditor } from './shelf/RecordEditor';
import { UnmatchedForm } from './UnmatchedForm';
import { VinylChoice } from './VinylChoice';

const nothing = () => {};
const pressing = (vinyl?: VinylLook): Album => {
  const cover = { id: 'one', artist: 'Blur', title: 'Parklife', dateAdded: 0, vinyl };
  return { id: 'one', artist: 'Blur', title: 'Parklife', dateAdded: 0, cover, records: [cover] };
};
const look = (kind: VinylLook['kind'], main = '#d7263d'): VinylLook => ({ kind, main, second: '#f4f1ea' });
const button = (vinyl?: VinylLook) => renderToStaticMarkup(<VinylChoice pressing={pressing(vinyl)} onChoose={nothing} />);
const editor = (onChooseVinyl?: () => void) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <RecordEditor pressing={pressing()} onChooseVinyl={onChooseVinyl} onClose={nothing} />
    </QueryClientProvider>,
  );

test('before anything is chosen, it asks about special vinyl', () => {
  assert.match(button(), /Coloured or special vinyl\?/);
});

test('once chosen, it says what the vinyl is', () => {
  assert.match(button(look('splatter')), /Splatter vinyl/);
  assert.match(button(look('solid')), /Coloured vinyl/);
  assert.doesNotMatch(button(look('solid')), /special vinyl\?/);
});

test('while adding, the editor only asks about the vinyl', () => {
  const html = editor(nothing);
  assert.match(html, /Kind of vinyl/);
  assert.doesNotMatch(html, /Added to your collection|Photograph yours/);
});

test('for a record already in the collection, the editor still has everything', () => {
  for (const part of [/Kind of vinyl/, /Added to your collection/, /Photograph yours/]) assert.match(editor(), part);
});

test('an album saved without a match can have its vinyl set too', () => {
  const html = renderToStaticMarkup(<UnmatchedForm title="B" artist="A" isSaving={false} onSave={nothing} />);
  assert.match(html, /Coloured or special vinyl\?/);
});
