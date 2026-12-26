import { useAlbumTicks } from '../../hooks/useAlbumTicks';
import { useCollectionQuery } from '../../hooks/useCollection';
import { useSimilarAlbums } from '../../hooks/useSimilarAlbums';
import { ListenBrainzCredit } from './ListenBrainzCredit';
import { LoadingCovers, TickCovers } from './TickCovers';

interface SimilarAlbumsProps {
  releaseGroupId: string;
  title: string;
}

/** What people who like an album often have too. Gone when nothing is known to be like it. */
export function SimilarAlbums({ releaseGroupId, title }: SimilarAlbumsProps) {
  const { data: collection } = useCollectionQuery();
  const { toggle, isSaving } = useAlbumTicks();
  const { albums, isPending } = useSimilarAlbums(releaseGroupId, collection);
  if (!isPending && albums.length === 0) return null;
  return (
    <section aria-labelledby="similar-albums" className="mt-8">
      <h3 id="similar-albums" className="text-lg font-semibold text-white">
        If you like {title}
      </h3>
      <p className="mb-4 mt-1 text-sm text-gray-400">Tick any you already have.</p>
      {isPending ? (
        <LoadingCovers />
      ) : (
        <TickCovers albums={albums} collection={collection} isSaving={isSaving} onToggle={(group) => void toggle(group)} />
      )}
      <ListenBrainzCredit />
    </section>
  );
}
