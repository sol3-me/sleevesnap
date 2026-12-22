import { Link } from '@tanstack/react-router';
import { ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useCaptureUploads } from '../contexts/CaptureUploadContext';
import { useCapturesQuery } from '../hooks/useCaptures';
import { reviewCount } from '../lib/captureTray';
import { fileToUploadPhoto, toUploadPhoto } from '../lib/resizePhoto';
import { Square, videoSquare, viewfinderSquare } from '../lib/viewfinder';
import { Icons } from './Icons';
import { ViewfinderFrame } from './ViewfinderFrame';

const FLASH_MS = 150;

/** "Add many": the camera stays open and every photo uploads in the background. */
export function BulkCapture() {
  const uploads = useCaptureUploads();
  const { data: tray } = useCapturesQuery();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [square, setSquare] = useState<Square | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isMounted = useRef(true);

  const openCamera = async () => {
    setError(null);
    setIsOpening(true);
    try {
      const opened = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          // Without a size, browsers may pick 640x480, too coarse to read a sleeve.
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          advanced: [{ focusMode: 'continuous' }],
        } as unknown as MediaTrackConstraints,
      });
      if (isMounted.current) setStream(opened);
      else opened.getTracks().forEach((track) => track.stop());
    } catch {
      setError("Can't open the camera. Check its permission, or choose photos instead.");
    } finally {
      setIsOpening(false);
    }
  };

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!stream) return;
    if (videoRef.current) videoRef.current.srcObject = stream;
    const container = containerRef.current;
    const measure = () => container && setSquare(viewfinderSquare(container.getBoundingClientRect()));
    const observer = new ResizeObserver(measure);
    if (container) observer.observe(container);
    return () => {
      observer.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      setIsVideoReady(false);
    };
  }, [stream]);

  const takePhoto = useCallback(() => {
    const video = videoRef.current;
    const container = containerRef.current;
    if (!video || !container || video.videoWidth === 0) return;
    const source = videoSquare(container.getBoundingClientRect(), { width: video.videoWidth, height: video.videoHeight });
    uploads.add(toUploadPhoto(video, { left: source.left, top: source.top, width: source.size, height: source.size }));
    setIsFlashing(true);
    window.setTimeout(() => setIsFlashing(false), FLASH_MS);
  }, [uploads]);

  const choosePhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const files: File[] = Array.from(event.target.files ?? []);
    event.target.value = '';
    // One at a time: decoding a whole crate of full-size photos at once can exhaust a phone's memory.
    for (const file of files) {
      try {
        uploads.add(await fileToUploadPhoto(file));
      } catch {
        toast.error(`Couldn't read ${file.name}`);
      }
    }
  };

  const { taken, uploading, failed, lastError } = uploads.state;
  const toReview = reviewCount(tray?.items ?? []);

  return (
    <div className="flex flex-col h-full min-h-0 p-4 md:p-8 pt-0 md:pt-0 text-white">
      {stream ? (
        <div ref={containerRef} className="flex-1 min-h-0 relative overflow-hidden rounded-3xl bg-vinyl-900 border border-white/10">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => setIsVideoReady(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
          {square && <ViewfinderFrame square={square} isCapturing={isFlashing} />}
          <div
            className={`absolute inset-0 bg-white pointer-events-none transition-opacity ${isFlashing ? 'opacity-80 duration-75' : 'opacity-0 duration-150'}`}
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6 rounded-3xl border-2 border-dashed border-white/10 bg-vinyl-900/60 text-center">
          <p className="max-w-xs text-sm text-gray-400">
            Photograph one sleeve after another. They're identified while you carry on, then you approve them in Review.
          </p>
          {error && (
            <p role="alert" className="max-w-xs rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-red-300">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={() => void openCamera()}
            disabled={isOpening}
            className="flex flex-col items-center gap-2 w-full max-w-xs py-6 rounded-2xl bg-gradient-to-br from-vinyl-accent to-red-500 text-white font-semibold shadow-lg shadow-vinyl-accent/25 transition-all active:scale-95 disabled:opacity-60"
          >
            <Icons.Camera />
            Open camera
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-2 w-full max-w-xs py-3 rounded-full border border-white/10 bg-white/5 text-gray-300 hover:bg-white/10 transition-colors text-sm font-medium"
          >
            <Icons.Upload />
            Choose photos
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void choosePhotos(e)} />
        </div>
      )}

      {failed > 0 && (
        <div role="alert" className="mt-3 flex items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          <span className="flex-1">
            {failed} {failed === 1 ? 'photo' : 'photos'} not saved. {lastError}
          </span>
          <button type="button" onClick={uploads.retryFailed} className="font-semibold underline underline-offset-2">Retry</button>
          <button type="button" onClick={uploads.discardFailed} className="underline underline-offset-2">Discard</button>
        </div>
      )}

      <div className="shrink-0 grid grid-cols-3 items-center pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="text-xs text-gray-400" aria-live="polite">
          {taken} taken
          <br />
          {uploading > 0 ? `${uploading} uploading` : taken > 0 && failed === 0 ? 'All saved' : ''}
        </p>
        {stream ? (
          <button
            type="button"
            onClick={takePhoto}
            disabled={!isVideoReady}
            className="justify-self-center w-20 h-20 rounded-full border-4 border-white flex items-center justify-center bg-vinyl-accent/20 hover:bg-vinyl-accent/40 transition-all active:scale-95 disabled:opacity-60"
            aria-label="Take photo"
          >
            <span className="w-16 h-16 bg-white rounded-full" />
          </button>
        ) : (
          <span />
        )}
        <Link
          to="/review"
          className="justify-self-end px-4 py-2.5 rounded-full border border-vinyl-accent/30 bg-vinyl-accent/10 text-vinyl-accent hover:bg-vinyl-accent/20 transition-colors text-sm font-semibold"
        >
          Review{toReview > 0 && ` (${toReview})`}
        </Link>
      </div>
    </div>
  );
}
