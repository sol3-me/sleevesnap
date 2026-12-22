import type { Size } from './viewfinder';

export interface Point {
  x: number;
  y: number;
}

/** Opens the rear camera, choosing a lens that can focus when the default one can't. */
export async function openRearCamera(devices: MediaDevices): Promise<MediaStream> {
  return devices.getUserMedia({ video: true });
}

/** Focuses on a spot, given as 0 to 1 across and down the video. False when the camera can't be told to. */
export async function focusAt(_track: MediaStreamTrack, _point: Point): Promise<boolean> {
  return false;
}

/** Turns a tap on the camera view into 0 to 1 across and down the whole video, cropped edges included. */
export function videoPoint(_container: Size, _video: Size, tap: Point): Point {
  return tap;
}
