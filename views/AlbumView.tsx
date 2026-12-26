import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import React, { useState } from 'react';
import { toast } from 'sonner';
import { AlbumCover } from '../components/AlbumCover';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EditionList } from '../components/EditionList';
import { FindMatch } from '../components/FindMatch';
import { Icons } from '../components/Icons';
import { ListeningLinks } from '../components/ListeningLinks';
import { OwnedPressings } from '../components/OwnedPressings';
import { SimilarAlbums } from '../components/suggestions/SimilarAlbums';
import { RecordEditor } from '../components/shelf/RecordEditor';
import { SaveSelectionBar } from '../components/SaveSelectionBar';
import {
  useCollectionQuery,
  useRemoveAlbumMutation,
  useSaveAlbumMutation,
  useUnmatchAlbumMutation,
} from '../hooks/useCollection';
import { useOpenArtist } from '../hooks/useOpenArtist';
import { useRepresentativePreferences } from '../hooks/useRepresentativePreferences';
import { albumCoverUrls, albumDetails, albumReleaseGroupId, findAlbum, ownedEditionIds, toAlbums, type Album } from '../lib/albums';
import { AlbumSelection, canSaveSelection, editionsToSave, tickedEditions, toggleEdition } from '../lib/albumSelection';
import { undoMatchPrompt } from '../lib/undoMatch';
import { toPressings } from '../lib/shelf/pressings';
import { getReleaseGroupReleases } from '../services/vinylService';

const routeApi = getRouteApi('/albums/$albumId');
const linkClassName = 'inline-flex items-center gap-1 text-gray-400 transition-colors hover:text-vinyl-accent';

export function AlbumView() {
  const { albumId } = routeApi.useParams();
  const { data: collection, isFetched, isError } = useCollectionQuery();
  const album = findAlbum(toAlbums(collection), albumId);

  return (
    <div className="mx-auto max-w-3xl p-4 md:p-8">
      <Link to="/" className="text-sm text-gray-400 transition-colors hover:text-white">
        ← Collection
      </Link>
      {album ? (
        <AlbumDetail key={album.id} album={album} />
      ) : (
        <p className="py-20 text-center text-gray-400">
          {isError ? "Your collection couldn't be loaded." : isFetched ? "This album isn't in your collection." : 'Loading…'}
        </p>
      )}
    </div>
  );
}

const AlbumDetail: React.FC<{ album: Album }> = ({ album }) => {
  const navigate = routeApi.useNavigate();
  const openArtist = useOpenArtist();
  const [isConfirmingRemoval, setIsConfirmingRemoval] = useState(false);
  const [isEditingDate, setIsEditingDate] = useState(false);
  const [isConfirmingUnmatch, setIsConfirmingUnmatch] = useState(false);
  const removeAlbum = useRemoveAlbumMutation();
  const unmatchAlbum = useUnmatchAlbumMutation();
  // The album was added when its first pressing was.
  const firstAdded = toPressings([album]).find(({ dateAdded }) => dateAdded === album.dateAdded);

  const releaseGroupId = albumReleaseGroupId(album);
  const searchTerms = encodeURIComponent(`${album.artist} ${album.title}`);

  const remove = () => {
    setIsConfirmingRemoval(false);
    removeAlbum.mutate(album.records, {
      onSuccess: () => {
        toast.success(`Removed "${album.title}"`);
        void navigate({ to: '/' });
      },
      onError: () => toast.error(`Failed to remove "${album.title}"`),
    });
  };

  const unmatch = async () => {
    setIsConfirmingUnmatch(false);
    try {
      const [unmatched] = await unmatchAlbum.mutateAsync(album.records[0].id);
      toast.success(`"${unmatched.title}" isn't matched any more`);
      void navigate({ to: '/albums/$albumId', params: { albumId: unmatched.id }, replace: true });
    } catch {
      toast.error('Failed to undo the match. Please try again.');
    }
  };

  const unmatchPrompt = undoMatchPrompt(album);

  return (
    <>
      <div className="mt-4 flex gap-4 md:gap-6">
        <div className="shrink-0">
          <AlbumCover urls={albumCoverUrls(album)} alt={`${album.title} cover`} className="h-32 w-32 md:h-52 md:w-52" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold tracking-tight text-white md:text-3xl">{album.title}</h2>
          <button
            type="button"
            onClick={() => void openArtist(album.artist)}
            className="mt-1 text-left text-gray-300 underline underline-offset-2 transition-colors hover:text-white"
          >
            {album.artist}
          </button>
          <p className="mt-2 text-sm text-gray-400">{albumDetails(album)}</p>
          <button
            type="button"
            onClick={() => setIsEditingDate(true)}
            title="Change when you added it"
            className="-my-1.5 inline-flex min-h-11 items-center gap-1.5 text-xs text-gray-400 transition-colors hover:text-white [&>svg]:h-3.5 [&>svg]:w-3.5"
          >
            Added {new Date(album.dateAdded).toLocaleDateString()} <Icons.Pencil />
          </button>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {releaseGroupId && (
              <a href={`https://musicbrainz.org/release-group/${releaseGroupId}`} target="_blank" rel="noreferrer" className={linkClassName}>
                MusicBrainz <Icons.ExternalLink />
              </a>
            )}
            <a href={`https://www.discogs.com/search/?q=${searchTerms}&type=all`} target="_blank" rel="noreferrer" className={linkClassName}>
              Discogs <Icons.ExternalLink />
            </a>
          </div>
          {releaseGroupId && (
            <button
              type="button"
              onClick={() => setIsConfirmingUnmatch(true)}
              disabled={unmatchAlbum.isPending}
              className="-mb-2 inline-flex min-h-11 items-center text-xs text-gray-400 underline underline-offset-2 transition-colors hover:text-white"
            >
              Wrong album?
            </button>
          )}
        </div>
      </div>

      <AlbumListeningLinks album={album} releaseGroupId={releaseGroupId} />

      <OwnedPressings album={album} />
      {isEditingDate && firstAdded && <RecordEditor pressing={firstAdded} onClose={() => setIsEditingDate(false)} />}

      {releaseGroupId && <SimilarAlbums releaseGroupId={releaseGroupId} title={album.title} />}

      {releaseGroupId ? (
        <OwnedEditions album={album} releaseGroupId={releaseGroupId} />
      ) : (
        <FindMatch
          album={album}
          onMatched={(albumId) => void navigate({ to: '/albums/$albumId', params: { albumId }, replace: true })}
        />
      )}

      <button
        type="button"
        onClick={() => setIsConfirmingRemoval(true)}
        disabled={removeAlbum.isPending}
        className="btn btn-danger mt-10"
      >
        <Icons.Trash /> Remove from collection
      </button>

      <ConfirmDialog
        {...unmatchPrompt}
        open={isConfirmingUnmatch}
        destructive={false}
        onConfirm={() => void unmatch()}
        onCancel={() => setIsConfirmingUnmatch(false)}
      />
      <ConfirmDialog
        open={isConfirmingRemoval}
        title={`Remove "${album.title}"?`}
        description={
          album.records.length > 1
            ? `All ${album.records.length} editions will be removed from your collection.`
            : 'It will be removed from your collection.'
        }
        confirmLabel="Remove"
        onConfirm={remove}
        onCancel={() => setIsConfirmingRemoval(false)}
      />
    </>
  );
};

const useEditions = (releaseGroupId: string | null) =>
  useQuery({
    queryKey: ['editions', releaseGroupId],
    queryFn: () => getReleaseGroupReleases(releaseGroupId!),
    enabled: Boolean(releaseGroupId),
  });

function AlbumListeningLinks({ album, releaseGroupId }: { album: Album; releaseGroupId: string | null }) {
  const { data } = useEditions(releaseGroupId);
  return <ListeningLinks kind="album" name={`${album.artist} ${album.title}`} links={data?.listeningLinks} />;
}

function OwnedEditions({ album, releaseGroupId }: { album: Album; releaseGroupId: string }) {
  const preferences = useRepresentativePreferences();
  const saveAlbum = useSaveAlbumMutation();
  const [selection, setSelection] = useState<AlbumSelection | null>(null);
  const { data: details, isFetching, refetch } = useEditions(releaseGroupId);

  const releases = details?.releases ?? [];
  const ownedIds = ownedEditionIds(album);
  const tickedIds = tickedEditions(selection, album.id, ownedIds);
  const canSave = canSaveSelection(selection, ownedIds);

  const save = () => {
    if (!selection) return;
    saveAlbum.mutate(
      {
        albumId: releaseGroupId,
        artist: album.artist,
        title: album.title,
        editions: editionsToSave(selection, releases, album.records),
      },
      {
        onSuccess: () => {
          setSelection(null);
          toast.success('Editions saved');
        },
        onError: () => toast.error('Failed to save. Please try again.'),
      },
    );
  };

  const count = `${tickedIds.length} ${tickedIds.length === 1 ? 'edition' : 'editions'} ticked`;
  return (
    <section className="mt-8">
      <h3 className="text-lg font-semibold text-white">Releases & variants</h3>
      <p className="mb-4 mt-1 text-sm text-gray-400">
        {ownedIds.length === 0 ? "You haven't said which edition you have yet. Tick any you own." : 'Tick every edition you own.'}
      </p>

      {isFetching && releases.length === 0 ? (
        <p className="flex items-center gap-2 py-3 text-sm text-gray-500">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-vinyl-accent border-t-transparent" />
          Loading editions...
        </p>
      ) : releases.length === 0 ? (
        <p className="py-3 text-sm text-gray-400">
          The editions couldn't be loaded from MusicBrainz.{' '}
          <button type="button" onClick={() => void refetch()} className="text-vinyl-accent underline">
            Try again
          </button>
        </p>
      ) : (
        <>
          <EditionList
            releases={releases}
            groupThumbnailUrl={album.cover.thumbnailUrl}
            onReleaseAction={(release) => {
              if (release.musicBrainzId) setSelection(toggleEdition(selection, album.id, ownedIds, release.musicBrainzId));
            }}
            tickedIds={tickedIds}
            isReleaseActionDisabled={() => saveAlbum.isPending}
            showFormatBuckets
            compact
            preferences={preferences}
          />
          {selection && (
            <SaveSelectionBar
              className="bottom-24 mt-4 md:bottom-4"
              summary={tickedIds.length === 0 ? 'Tick at least one edition, or remove the album below.' : canSave ? count : 'No changes to save.'}
              canSave={canSave}
              isSaving={saveAlbum.isPending}
              onSave={save}
            />
          )}
        </>
      )}
    </section>
  );
}
