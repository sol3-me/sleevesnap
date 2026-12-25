import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useSetCoverPhotoMutation } from '../hooks/useCollection';
import { useDialog } from '../hooks/useDialog';
import { liveCoversQueryKey } from '../hooks/useLiveCovers';
import { albumCoverUrls, type Album } from '../lib/albums';
import { AlbumCover } from './AlbumCover';

interface CoverSwapProps {
  album: Album;
  /** The new cover as bare base64. */
  photo: string;
  onClose: () => void;
}

/** Shows a new cover photo beside the album's current cover, to replace it or not. */
export function CoverSwap({ album, photo, onClose }: CoverSwapProps) {
  const queryClient = useQueryClient();
  const setCover = useSetCoverPhotoMutation();
  const dialogRef = useDialog(onClose);

  const replace = async () => {
    try {
      await setCover.mutateAsync({ id: album.cover.id, photo });
      void queryClient.invalidateQueries({ queryKey: liveCoversQueryKey });
      toast.success('Cover replaced');
      onClose();
    } catch {
      toast.error("The cover couldn't be replaced. Please try again.");
    }
  };

  const picture = 'aspect-square w-full';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cover-swap-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-vinyl-900 p-5 text-white outline-none"
      >
        <h2 id="cover-swap-title" className="font-semibold">Replace the cover?</h2>
        <p className="truncate text-sm text-gray-400">{album.title}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-center text-xs text-gray-400">
          <div className="space-y-1.5">
            <AlbumCover urls={albumCoverUrls(album)} alt="Current cover" className={picture} />
            <p>Now</p>
          </div>
          <div className="space-y-1.5">
            <AlbumCover src={`data:image/jpeg;base64,${photo}`} alt="New cover" className={picture} />
            <p>New</p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={onClose} className="btn btn-quiet">
            Cancel
          </button>
          <button type="button" onClick={() => void replace()} disabled={setCover.isPending} className="btn btn-main">
            Replace
          </button>
        </div>
      </div>
    </div>
  );
}
