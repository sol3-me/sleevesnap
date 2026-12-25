import type { Album } from './albums';
import { ownedEditionIds } from './albums';

/** What to ask before undoing an album's latest match. */
export function undoMatchPrompt(album: Album): { title: string; description: string; confirmLabel: string } {
  const [from] = album.records.flatMap(({ matchedFrom }) => matchedFrom ?? []).sort((a, b) => b.at - a.at);
  if (from?.joined) {
    return {
      title: `Take "${from.title}" back out?`,
      description: `You matched "${from.title}" by ${from.artist} to this album, which you already had. It becomes its own album again, ready to match to another. "${album.title}" stays.`,
      confirmLabel: 'Take it out',
    };
  }

  const editions = ownedEditionIds(album).length;
  const kept = 'Your photo, vinyl and the date you added it stay.';
  const lost =
    editions > 1
      ? ` The ${editions} editions you ticked are cleared, leaving one record.`
      : editions === 1
        ? ' The edition you ticked is cleared.'
        : '';
  return from
    ? {
        title: `Undo the match to "${album.title}"?`,
        description: `It goes back to "${from.title}" by ${from.artist}, ready to match to another album. ${kept}${lost}`,
        confirmLabel: 'Undo match',
      }
    : {
        title: `Unmatch "${album.title}"?`,
        description: `It stays in your collection under this name, ready to match to the right album. ${kept}${lost}`,
        confirmLabel: 'Unmatch',
      };
}
