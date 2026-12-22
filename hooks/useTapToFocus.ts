import { PointerEvent, RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { focusAt, focusContinuously, Point, videoPoint } from '../lib/camera';

const RING_MS = 900;
/** Long enough to take the photo; then the camera follows the next sleeve by itself again. */
const HOLD_MS = 4000;

/** Lets a tap on the camera view focus there. `ring` is where to draw the marker, while it shows. */
export function useTapToFocus(videoRef: RefObject<HTMLVideoElement | null>) {
  const [ring, setRing] = useState<Point | null>(null);
  const timers = useRef<number[]>([]);
  const clearTimers = () => timers.current.forEach((timer) => window.clearTimeout(timer));
  useEffect(() => clearTimers, []);

  const onPointerDown = useCallback(
    async (event: PointerEvent<HTMLElement>) => {
      const video = videoRef.current;
      const track = (video?.srcObject as MediaStream | null)?.getVideoTracks()[0];
      if (!video || !track || video.videoWidth === 0) return;
      const box = event.currentTarget.getBoundingClientRect();
      const tap = { x: event.clientX - box.left, y: event.clientY - box.top };
      const point = videoPoint(box, { width: video.videoWidth, height: video.videoHeight }, tap);
      // No marker when the camera can't focus on request: it would claim something that didn't happen.
      if (!(await focusAt(track, point))) return;
      clearTimers();
      setRing(tap);
      timers.current = [
        window.setTimeout(() => setRing(null), RING_MS),
        window.setTimeout(() => void focusContinuously(track), HOLD_MS),
      ];
    },
    [videoRef],
  );

  return { ring, onPointerDown };
}
