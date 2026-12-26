import type { SearchResultGroup, VinylRecord } from '../../types';

export interface MoreByAlbumsProps {
  artist: { id: string; name: string };
  albums: SearchResultGroup[];
  collection: VinylRecord[];
  isSaving: (group: SearchResultGroup) => boolean;
  onToggle: (group: SearchResultGroup) => void;
  onDone: () => void;
}

export function MoreByAlbums(_props: MoreByAlbumsProps) {
  return null;
}
