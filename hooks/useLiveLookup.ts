import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Album, findAlbum } from '../lib/albums';
import { follow, NOTHING_IN_VIEW, Sighting } from '../lib/liveLookup';
import type { LiveLookupRequest } from '../lib/liveLookup.worker';
import { viewToSearch } from '../lib/sleevePhoto';
import type { LiveCovers } from '../services/liveLookupService';
import { logEvent, logWarn } from '../services/telemetry';

/** Often enough to feel instant, without draining the battery. */
const LOOK_EVERY_MS = 200;
/** Frames without a sleeve, about 3 seconds, before "Not this one" is taken to be about an earlier sleeve. */
const REJECTION_LASTS = 15;

interface LiveLookupOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  containerRef: RefObject<HTMLElement | null>;
  covers: LiveCovers['covers'];
  albums: Album[];
}

/** Watches the camera for sleeves the user already owns, for as long as it's mounted. */
export function useLiveLookup({ videoRef, containerRef, covers, albums }: LiveLookupOptions) {
  const [view, setView] = useState(NOTHING_IN_VIEW);
  const [wasRejected, setWasRejected] = useState(false);
  const rejected = useRef(new Set<string>());
  const workerRef = useRef<Worker | null>(null);
  const albumsRef = useRef(albums);
  albumsRef.current = albums;

  useEffect(() => {
    const worker = new Worker(new URL('../lib/liveLookup.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    let timer = 0;
    let startedAt = 0;
    let framesWithoutSleeve = 0;

    const lookAgain = () => {
      timer = window.setTimeout(look, Math.max(0, LOOK_EVERY_MS - (performance.now() - startedAt)));
    };
    const look = () => {
      startedAt = performance.now();
      const [video, container] = [videoRef.current, containerRef.current];
      if (!video || !container || video.videoWidth === 0 || document.hidden) return lookAgain();
      const frame = viewToSearch(video, container.getBoundingClientRect());
      worker.postMessage({ view: frame } satisfies LiveLookupRequest, [frame.data.buffer]);
    };
    worker.onmessage = ({ data: { corners, recordId } }: MessageEvent<Sighting>) => {
      const id = recordId && findAlbum(albumsRef.current, recordId)?.id;
      const albumId = id && !rejected.current.has(id) ? id : null;
      framesWithoutSleeve = corners ? 0 : framesWithoutSleeve + 1;
      if (framesWithoutSleeve >= REJECTION_LASTS) setWasRejected(false);
      setView((current) => follow(current, { corners, albumId }));
      lookAgain();
    };
    worker.onerror = (event) => logWarn('live-lookup', 'Stopped watching the camera', { error: event.message });
    look();

    return () => {
      window.clearTimeout(timer);
      worker.terminate();
    };
  }, [videoRef, containerRef]);

  useEffect(() => workerRef.current?.postMessage({ covers } satisfies LiveLookupRequest), [covers]);

  const album = view.albumId ? findAlbum(albums, view.albumId) : undefined;
  useEffect(() => {
    if (!view.albumId) return;
    logEvent('live-lookup', 'Recognised an owned album', { albumId: view.albumId });
    setWasRejected(false);
  }, [view.albumId]);

  /** Stops the album shown from being suggested again until the camera is next opened. */
  const reject = useCallback(() => {
    if (!view.albumId) return;
    logEvent('live-lookup', 'Told that an album was wrong', { albumId: view.albumId });
    rejected.current.add(view.albumId);
    setWasRejected(true);
    setView(NOTHING_IN_VIEW);
  }, [view.albumId]);

  return { view, album, wasRejected, reject };
}
