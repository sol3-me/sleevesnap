import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { useMatchAlbumMutation } from '../hooks/useCollection';
import type { Album } from '../lib/albums';
import { searchVinylReleaseGroups } from '../services/vinylService';
import type { SearchResultGroup } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { MatchSuggestions } from './MatchSuggestions';

interface FindMatchProps {
  album: Album;
  /** Called once the album is linked to this release group. */
  onMatched: (releaseGroupId: string) => void;
}

/** Looks for an unmatched album on MusicBrainz, and links it to the one the user picks. */
export function FindMatch({ album, onMatched }: FindMatchProps) {
  const { title, artist } = album;
  const [chosen, setChosen] = useState<SearchResultGroup | null>(null);
  // The photo taken when it was saved, if there was one.
  const [sleeve] = useState(() => (album.cover.coverSource === 'user' ? { recordId: album.cover.id } : undefined));
  const matchAlbum = useMatchAlbumMutation();
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['match-suggestions', title, artist],
    queryFn: () => searchVinylReleaseGroups({ mode: 'indexed', intent: { title, artist }, loosen: true, page: 1, pageSize: 5 }),
    // Coming back to the page shouldn't search MusicBrainz again.
    staleTime: 5 * 60 * 1000,
  });

  const match = async ({ releaseGroupId, artist, title, firstReleaseDate }: SearchResultGroup) => {
    setChosen(null);
    try {
      await matchAlbum.mutateAsync({ recordId: album.records[0].id, releaseGroupId, artist, title, releaseDate: firstReleaseDate });
      toast.success(`Matched to "${title}"`);
      onMatched(releaseGroupId);
    } catch {
      toast.error('Failed to match. Please try again.');
    }
  };

  return (
    <section className="mt-8">
      <h3 className="mb-1 text-lg font-semibold text-white">Find a match</h3>
      {data ? (
        <MatchSuggestions
          title={title}
          artist={artist}
          groups={data.groups}
          isLoose={data.isLoose ?? false}
          disabled={matchAlbum.isPending}
          sleeve={sleeve}
          onChoose={setChosen}
        />
      ) : isFetching ? (
        <p className="flex items-center gap-2 py-3 text-sm text-gray-500">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-vinyl-accent border-t-transparent" />
          Looking on MusicBrainz…
        </p>
      ) : (
        <p className="py-3 text-sm text-gray-400">
          MusicBrainz couldn't be searched.{' '}
          <button type="button" onClick={() => void refetch()} className="text-vinyl-accent underline">
            Try again
          </button>
        </p>
      )}

      <ConfirmDialog
        open={chosen !== null}
        title={`Match to "${chosen?.title}"?`}
        description={`${[chosen?.artist, chosen?.firstReleaseDate?.slice(0, 4)].filter(Boolean).join(', ')}. Your photo and the date you added it stay.`}
        confirmLabel="Match"
        destructive={false}
        onConfirm={() => chosen && void match(chosen)}
        onCancel={() => setChosen(null)}
      />
    </section>
  );
}
