import type { Song } from '../../types';
import { songLength, toSides } from '../../lib/songs';

interface TrackListProps {
  songs: Song[];
  /** The colour behind the list. */
  background: string;
}

/** What's on a record, side by side. */
export function TrackList({ songs, background }: TrackListProps) {
  return (
    <>
      {toSides(songs).map(({ heading, songs: onSide }) => (
        <section key={heading} className="mb-4">
          {heading && <h3 className="mb-1 text-sm font-bold">{heading}</h3>}
          <ol>
            {onSide.map(({ disc, number, title, seconds }) => (
              <li key={`${disc}/${number}`} className="flex items-baseline gap-3 py-1 text-sm">
                <span className="w-6 shrink-0 tabular-nums opacity-65">{number}</span>
                <span className="min-w-0 flex-1">{title}</span>
                <span className="tabular-nums opacity-65">{songLength(seconds)}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </>
  );
}
