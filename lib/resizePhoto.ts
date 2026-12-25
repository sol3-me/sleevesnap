/** Plenty for identification (the AI sees 1024px) without slow uploads. */
const MAX_PHOTO_SIDE = 1280;

/** Draws part of an image to a JPEG no larger than MAX_PHOTO_SIDE, returned as bare base64. */
export function toUploadPhoto(
  source: CanvasImageSource,
  crop: { left: number; top: number; width: number; height: number },
): string {
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(crop.width, crop.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(crop.width * scale);
  canvas.height = Math.round(crop.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot process photos');
  context.drawImage(source, crop.left, crop.top, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

export async function fileToUploadPhoto(file: Blob): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    return toUploadPhoto(bitmap, { left: 0, top: 0, width: bitmap.width, height: bitmap.height });
  } finally {
    bitmap.close();
  }
}
