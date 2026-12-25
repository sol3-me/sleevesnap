import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { guessToFields } from '../lib/aiGuessFields';
import { ScanVisionSuggestion } from '../types';
import { AiGuessChips } from './AiGuessChips';
import { AiGuessSearchFields } from './AiGuessSearchFields';
import { CoverSearchStatus } from './CoverSearchStatus';
import { SearchOutcome } from './SearchOutcome';

const nothing = () => {};
const outcome = (resultCount: number, isLoose: boolean) =>
  renderToStaticMarkup(<SearchOutcome resultCount={resultCount} isLoose={isLoose} onEditTitle={nothing} onRetake={nothing} />);

const wrong: ScanVisionSuggestion = {
  title: 'Grand Theft Auto V: The Album',
  artist: 'Various Artists',
  year: '2013',
  confidence: 0.95,
  validated: false,
};

test('similar results are never passed off as a match', () => {
  assert.match(outcome(3, true), /No exact match/);
  assert.equal(outcome(3, false), '');
});

test('finding nothing always leaves something to do', () => {
  const html = outcome(0, true);
  assert.match(html, /<button[^>]*>Edit the title/);
  assert.match(html, /<button[^>]*>Take another photo/);
  assert.doesNotMatch(html, /<a /, 'nobody should be sent out of the app to do admin');
});

test('a confident guess with no match is not shown as High anywhere', () => {
  const chips = renderToStaticMarkup(<AiGuessChips guesses={[wrong]} onApplyGuess={nothing} />);
  const fields = renderToStaticMarkup(
    <AiGuessSearchFields guesses={[wrong]} value={guessToFields(wrong)} onChange={nothing} onSubmit={nothing} />,
  );
  assert.doesNotMatch(chips, /High/);
  assert.match(chips, /Not found/);
  assert.doesNotMatch(fields, /High/);
});

test('only the guess that led to a matching cover is green', () => {
  const chip = (more: object) => renderToStaticMarkup(<AiGuessChips guesses={[{ ...wrong, ...more }]} onApplyGuess={nothing} />);
  assert.match(chip({ validated: true, coverMatchIds: ['a'] }), /green/);
  assert.doesNotMatch(chip({ validated: true }), /green/);
});

test('each field says where its value came from, not how sure the AI was overall', () => {
  const fields = (validated: boolean) =>
    renderToStaticMarkup(
      <AiGuessSearchFields guesses={[{ ...wrong, validated }]} value={guessToFields(wrong)} onChange={nothing} onSubmit={nothing} />,
    );
  assert.equal(fields(false).match(/AI guess</g)?.length, 3);
  assert.equal(fields(true).match(/On MusicBrainz ✓/g)?.length, 3);
  assert.doesNotMatch(fields(true), /High/);
});

test('looking for the cover says what is happening, and never that the album is wrong', () => {
  const status = (state: 'comparing' | 'widening' | 'matched' | 'none') =>
    renderToStaticMarkup(<CoverSearchStatus state={state} onEditTitle={nothing} />);
  assert.match(status('comparing'), /Comparing covers with your photo/);
  assert.match(status('widening'), /Looking further for a cover like yours/);
  assert.match(status('widening'), /<button[^>]*>Edit the title/);
  assert.match(status('none'), /find a cover like yours/);
  assert.equal(status('matched'), '');
});
