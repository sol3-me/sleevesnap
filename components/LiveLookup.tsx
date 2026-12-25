import { RefObject, useEffect, useMemo, useState } from 'react';
import { useLiveLookup } from '../hooks/useLiveLookup';
import { Album, toAlbums } from '../lib/albums';
import { takeSleevePhoto, takeStraightPhoto } from '../lib/sleevePhoto';
import type { Square } from '../lib/viewfinder';
import type { LiveCovers } from '../services/liveLookupService';
import type { VinylRecord } from '../types';
import { CoverSwap } from './CoverSwap';
import { LiveLookupOverlay } from './LiveLookupOverlay';

interface LiveLookupProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  containerRef: RefObject<HTMLElement | null>;
  square: Square;
  covers: LiveCovers;
  collection: VinylRecord[];
  /** Kept true while a photo would mean the user disagrees: an owned album is showing, or was just rejected. */
  isDoubted: RefObject<boolean>;
  /** Whether a replacement cover is squared up to the sleeve. */
  isStraightening: boolean;
  onOpen: (album: Album) => void;
}

/** Says whether you own the sleeve the camera is pointed at, without taking a photo. */
export function LiveLookup({ videoRef, containerRef, square, covers, collection, isDoubted, isStraightening, onOpen }: LiveLookupProps) {
  const albums = useMemo(() => toAlbums(collection), [collection]);
  const { view, album, wasRejected, reject } = useLiveLookup({ videoRef, containerRef, covers: covers.covers, albums });
  const [newCover, setNewCover] = useState<{ album: Album; photo: string } | null>(null);
  useEffect(() => {
    isDoubted.current = album !== undefined || wasRejected;
    return () => {
      isDoubted.current = false;
    };
  }, [isDoubted, album, wasRejected]);

  const takeNewCover = async () => {
    const [video, container] = [videoRef.current, containerRef.current];
    if (!album || !video || !container) return;
    const view = container.getBoundingClientRect();
    const photo = isStraightening ? await takeStraightPhoto(video, view) : takeSleevePhoto(video, view, false);
    setNewCover({ album, photo });
  };

  return (
    <>
      <LiveLookupOverlay
        view={view}
        square={square}
        album={album}
        wasRejected={wasRejected}
        missing={covers.missing}
        onOpen={() => album && onOpen(album)}
        onReject={reject}
        onNewCover={() => void takeNewCover()}
      />
      {newCover && (
        // Taps on it would otherwise refocus the camera behind.
        <div onPointerDown={(event) => event.stopPropagation()}>
          <CoverSwap {...newCover} onClose={() => setNewCover(null)} />
        </div>
      )}
    </>
  );
}
