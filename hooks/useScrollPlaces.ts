import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { scrollPlaceOf } from '../lib/scrollPlace';

/**
 * Opens each page at the top, or where you left it (see scrollPlaceOf). The
 * router can do this for the window, but pages here scroll inside the layout,
 * and it sends anything other than the window back to the top.
 */
export function useScrollPlaces() {
  const router = useRouter();
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const places = new Map<string, number>();
    const stopLeaving = router.subscribe('onBeforeLoad', ({ fromLocation }) => {
      if (fromLocation && scrollerRef.current) places.set(scrollPlaceOf(fromLocation), scrollerRef.current.scrollTop);
    });
    const stopArriving = router.subscribe('onRendered', ({ toLocation, pathChanged }) => {
      if (pathChanged) scrollerRef.current?.scrollTo({ top: places.get(scrollPlaceOf(toLocation)) ?? 0, behavior: 'instant' });
    });
    return () => {
      stopLeaving();
      stopArriving();
    };
  }, [router]);

  return scrollerRef;
}
