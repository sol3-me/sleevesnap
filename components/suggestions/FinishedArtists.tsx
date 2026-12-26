import { Link } from '@tanstack/react-router';

interface FinishedArtistsProps {
  artists: Array<{ id: string; name: string }>;
}

/** Artists with nothing left to add, in one short row that slides sideways. */
export function FinishedArtists({ artists }: FinishedArtistsProps) {
  if (artists.length === 0) return null;
  return (
    <div className="mt-3 flex items-center gap-4 text-sm">
      <h4 className="shrink-0 font-semibold text-green-400">Finished</h4>
      <ul className="no-scrollbar -mr-4 flex min-w-0 flex-1 gap-4 overflow-x-auto pr-4 md:mr-0 md:pr-0">
        {artists.map(({ id, name }) => (
          <li key={id} className="shrink-0">
            <Link
              to="/artists/$artistId"
              params={{ artistId: id }}
              search={{ name, page: 1 }}
              className="flex min-h-11 items-center text-gray-300 transition-colors hover:text-white"
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
