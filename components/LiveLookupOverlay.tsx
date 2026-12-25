import type { LiveView } from '../lib/liveLookup';
import type { Square } from '../lib/viewfinder';
import type { Album } from '../lib/albums';

export interface LiveLookupOverlayProps {
  view: LiveView;
  square: Square;
  album?: Album;
  wasRejected: boolean;
  missing: number;
  onOpen: () => void;
  onReject: () => void;
  onSearch: () => void;
}

export function LiveLookupOverlay(_props: LiveLookupOverlayProps) {
  return null;
}
