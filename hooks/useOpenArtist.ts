import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { resolveArtistEntityByName } from '../lib/entityResolvers';

/** Finds an artist on MusicBrainz by name and opens their page. */
export function useOpenArtist(): (artistName: string) => Promise<void> {
  const navigate = useNavigate();
  return async (artistName) => {
    try {
      const artist = await resolveArtistEntityByName(artistName.trim());
      if (!artist) {
        toast.error('Could not find a matching artist detail page.');
        return;
      }
      void navigate({ to: '/artists/$artistId', params: { artistId: artist.id }, search: { name: artist.name, page: 1 } });
    } catch {
      toast.error('Failed to open artist detail page. Please try again.');
    }
  };
}
