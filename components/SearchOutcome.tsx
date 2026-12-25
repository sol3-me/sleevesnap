import { isDemo } from '../lib/demo/isDemo';

interface SearchOutcomeProps {
  resultCount: number;
  /** True when nothing matched, so the results are only similar. */
  isLoose: boolean;
  onEditTitle: () => void;
  onRetake: () => void;
}

/** What to make of a sleeve search's results, and what to do when there aren't any. */
export function SearchOutcome({ resultCount, isLoose, onEditTitle, onRetake }: SearchOutcomeProps) {
  if (resultCount > 0) {
    return isLoose ? (
      <p className="px-1 text-sm text-amber-200">No exact match. These are the closest we found.</p>
    ) : null;
  }
  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center">
      <p className="text-sm text-gray-300">Nothing {isDemo ? 'in the demo' : 'on MusicBrainz'} looks like this. Check the title against the sleeve.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onEditTitle} className="btn-small btn-main">Edit the title</button>
        <button type="button" onClick={onRetake} className="btn-small btn-quiet">Take another photo</button>
      </div>
      <a
        href="https://musicbrainz.org/release/add"
        target="_blank"
        rel="noreferrer"
        className="text-xs text-gray-400 underline underline-offset-2 hover:text-white"
      >
        Not listed yet? Add it to MusicBrainz
      </a>
    </div>
  );
}
