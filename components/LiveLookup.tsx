import { RefObject, useEffect, useMemo } from 'react';
import { useLiveLookup } from '../hooks/useLiveLookup';
import { Album, toAlbums } from '../lib/albums';
import type { Square } from '../lib/viewfinder';
import type { LiveCovers } from '../services/liveLookupService';
import type { VinylRecord } from '../types';
import { LiveLookupOverlay } from './LiveLookupOverlay';

interface LiveLookupProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  containerRef: RefObject<HTMLElement | null>;
  square: Square;
  covers: LiveCovers;
  collection: VinylRecord[];
  /** Kept true while a photo would mean the user disagrees: an owned album is showing, or was just rejected. */
  isDoubted: RefObject<boolean>;
  onOpen: (album: Album) => void;
  onSearch: () => void;
}

/** Says whether you own the sleeve the camera is pointed at, without taking a photo. */
export function LiveLookup({ videoRef, containerRef, square, covers, collection, isDoubted, onOpen, onSearch }: LiveLookupProps) {
  const albums = useMemo(() => toAlbums(collection), [collection]);
  const { view, album, wasRejected, reject } = useLiveLookup({ videoRef, containerRef, covers: covers.covers, albums });
  useEffect(() => {
    isDoubted.current = album !== undefined || wasRejected;
    return () => {
      isDoubted.current = false;
    };
  }, [isDoubted, album, wasRejected]);

  return (
    <LiveLookupOverlay
      view={view}
      square={square}
      album={album}
      wasRejected={wasRejected}
      missing={covers.missing}
      onOpen={() => album && onOpen(album)}
      onReject={reject}
      onSearch={onSearch}
    />
  );
}
