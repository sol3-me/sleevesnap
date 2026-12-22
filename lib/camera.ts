import type { Size } from './viewfinder';

export interface Point {
  x: number;
  y: number;
}

// Focus controls are in the Image Capture spec but not TypeScript's DOM types.
type FocusCapabilities = MediaTrackCapabilities & { focusMode?: string[] };

const VIDEO: MediaTrackConstraints = {
  facingMode: 'environment',
  // Without a size, browsers may pick 640x480, too coarse to read a sleeve.
  width: { ideal: 1920 },
  height: { ideal: 1080 },
};

/** How Chrome on Android names rear lenses. Other browsers don't match, so they keep their default. */
const ANDROID_REAR_LENS = /facing back/i;

function focusModes(track: MediaStreamTrack): string[] {
  return (track.getCapabilities?.() as FocusCapabilities | undefined)?.focusMode ?? [];
}

const stop = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

const canAutofocus = (stream: MediaStream) => focusModes(stream.getVideoTracks()[0]!).includes('continuous');

async function applyFocus(track: MediaStreamTrack, settings: Record<string, unknown>): Promise<boolean> {
  try {
    await track.applyConstraints({ advanced: [settings] } as MediaTrackConstraints);
    return true;
  } catch {
    return false;
  }
}

export async function focusContinuously(track: MediaStreamTrack): Promise<void> {
  if (focusModes(track).includes('continuous')) await applyFocus(track, { focusMode: 'continuous' });
}

/** Opens the rear camera, choosing a lens that can focus when the default one can't. */
export async function openRearCamera(devices: MediaDevices): Promise<MediaStream> {
  let stream = await devices.getUserMedia({ video: VIDEO });
  if (!canAutofocus(stream)) stream = await findFocusingLens(devices, stream);
  await focusContinuously(stream.getVideoTracks()[0]!);
  return stream;
}

async function findFocusingLens(devices: MediaDevices, original: MediaStream): Promise<MediaStream> {
  const originalId = original.getVideoTracks()[0]!.getSettings().deviceId;
  const others = (await devices.enumerateDevices()).filter(
    (d) => d.kind === 'videoinput' && d.deviceId !== originalId && ANDROID_REAR_LENS.test(d.label),
  );
  if (others.length === 0) return original;

  // Phones allow one open lens at a time, so each must close before the next opens.
  stop(original);
  for (const { deviceId } of others) {
    try {
      const candidate = await devices.getUserMedia({
        video: { width: VIDEO.width, height: VIDEO.height, deviceId: { exact: deviceId } },
      });
      if (canAutofocus(candidate)) return candidate;
      stop(candidate);
    } catch {
      // This lens can't be opened; try the next.
    }
  }
  return devices.getUserMedia({ video: VIDEO });
}

/** Focuses on a spot, given as 0 to 1 across and down the video. False when the camera can't be told to. */
export async function focusAt(track: MediaStreamTrack, point: Point): Promise<boolean> {
  const modes = focusModes(track);
  const focusMode = ['single-shot', 'continuous'].find((mode) => modes.includes(mode));
  return focusMode ? applyFocus(track, { focusMode, pointsOfInterest: [point] }) : false;
}

/** Turns a tap on the camera view into 0 to 1 across and down the whole video, cropped edges included. */
export function videoPoint(container: Size, video: Size, tap: Point): Point {
  const scale = Math.max(container.width / video.width, container.height / video.height);
  const along = (tapped: number, shown: number, full: number) =>
    Math.min(1, Math.max(0, (tapped + (full * scale - shown) / 2) / (full * scale)));
  return {
    x: along(tap.x, container.width, video.width),
    y: along(tap.y, container.height, video.height),
  };
}
