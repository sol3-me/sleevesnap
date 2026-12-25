import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MatchSuggestions } from './MatchSuggestions';
import { UnmatchedForm } from './UnmatchedForm';

const nothing = () => {};
const form = (title: string, artist: string) =>
  renderToStaticMarkup(<UnmatchedForm title={title} artist={artist} isSaving={false} onSave={nothing} />);
const suggestions = (isLoose: boolean, titles = ['Grand Theft Auto VI']) =>
  renderToStaticMarkup(
    <MatchSuggestions
      title="GTA VI"
      artist="Various Artists"
      groups={titles.map((title) => ({ releaseGroupId: title, title, artist: 'Various Artists', releaseGroupUrl: '' }))}
      isLoose={isLoose}
      disabled={false}
      onChoose={nothing}
    />,
  );

test('the title and artist found so far are shown for approval before an album is saved unmatched', () => {
  const html = form('GTA VI', 'Various Artists');
  assert.match(html, /value="GTA VI"/);
  assert.match(html, /value="Various Artists"/);
  assert.match(html, /<button type="submit" class/);
});

test("an album can't be saved unmatched without both a title and an artist", () => {
  for (const html of [form('GTA VI', ' '), form('', 'Various Artists')]) {
    assert.match(html, /<button type="submit" disabled/);
  }
});

test('similar albums are offered as a question, never as the match', () => {
  assert.match(suggestions(true), /Did you mean…/);
  assert.match(suggestions(false), /Is it this one\?/);
  assert.match(suggestions(true), /Grand Theft Auto VI/);
});

test('when nothing is similar the search is ready to edit', () => {
  const html = suggestions(true, []);
  assert.match(html, /Nothing on MusicBrainz goes by this title and artist yet/);
  assert.match(html, /value="GTA VI"/);
});
