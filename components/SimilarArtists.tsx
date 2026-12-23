import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useCollectionQuery } from '../hooks/useCollection';
import { toAlbums } from '../lib/albums';
import { isDemo } from '../lib/demo/isDemo';
import { getSimilarArtists } from '../services/artistService';

const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * Artists the same people listen to. ListenBrainz can take a while, so this keeps
 * the same height throughout: the albums below mustn't move while being ticked.
 */
export function SimilarArtists({ artistId }: { artistId: string }) {
  const { data: collection } = useCollectionQuery();
  const { data: artists = [], isPending, isError } = useQuery({
    queryKey: ['similar-artists', artistId],
    queryFn: () => getSimilarArtists(artistId),
    staleTime: Infinity,
    retry: false,
  });

  // The demo is built without them when ListenBrainz can't be asked.
  if (isDemo && artists.length === 0) return null;

  const ownedAlbums = new Map<string, number>();
  for (const { artist } of toAlbums(collection)) {
    ownedAlbums.set(nameKey(artist), (ownedAlbums.get(nameKey(artist)) ?? 0) + 1);
  }

  return (
    <section aria-labelledby="similar-artists" className="mt-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="similar-artists" className="text-sm font-semibold text-gray-300">
          Similar artists
        </h3>
        <a
          href={`https://listenbrainz.org/artist/${artistId}/`}
          target="_blank"
          rel="noreferrer"
          className="text-[11px] text-gray-500 transition-colors hover:text-white"
        >
          From ListenBrainz
        </a>
      </div>
      {artists.length === 0 && (
        <p role="status" className="mt-2 flex h-11 items-center text-sm text-gray-500">
          {isPending ? 'Looking…' : isError ? "Can't reach ListenBrainz right now." : 'None found.'}
        </p>
      )}
      <ul className={`no-scrollbar -mx-4 mt-2 h-11 gap-2 overflow-x-auto px-4 md:mx-0 md:px-0 ${artists.length === 0 ? 'hidden' : 'flex'}`}>
        {artists.map(({ id, name }) => {
          const owned = ownedAlbums.get(nameKey(name));
          return (
            <li key={id} className="shrink-0">
              <Link
                to="/artists/$artistId"
                params={{ artistId: id }}
                search={{ name, page: 1 }}
                className="btn btn-quiet px-4 font-medium"
              >
                {name}
                {owned && <span className="text-xs font-semibold text-green-400">{owned} owned</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
