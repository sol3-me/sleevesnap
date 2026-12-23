export interface Size {
  width: number;
  height: number;
}

export interface Square {
  left: number;
  top: number;
  size: number;
}

/** Fraction of the shorter side the square capture frame occupies. */
export const FRAME_RATIO = 0.82;

/** The capture frame, centred within the camera view. */
export function viewfinderSquare(container: Size): Square {
  const size = Math.min(container.width, container.height) * FRAME_RATIO;
  return { size, left: (container.width - size) / 2, top: (container.height - size) / 2 };
}

/**
 * The same frame in the video's own pixels. The video is shown object-cover:
 * scaled to fill the container, then centred and cropped. This reverses that.
 */
export function videoSquare(container: Size, video: Size): Square {
  const scale = Math.max(container.width / video.width, container.height / video.height);
  const frame = viewfinderSquare(container);
  return {
    size: frame.size / scale,
    left: (frame.left + (video.width * scale - container.width) / 2) / scale,
    top: (frame.top + (video.height * scale - container.height) / 2) / scale,
  };
}
