const COLUMNS = 9;
const ROWS = 8;
/** Pixels averaged for each square of the grid, across and down. */
const BLOCK = 16;

async function loadPhoto(photo: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = /^(\/|https?:|data:)/.test(photo) && !photo.startsWith('/9j/') ? photo : `data:image/jpeg;base64,${photo}`;
  await image.decode();
  return image;
}

/** The same fingerprint as server/imageHash.ts: for each square of a small grey copy, whether it's lighter than the next. */
export async function hashPhoto(photo: string): Promise<string> {
  const image = await loadPhoto(photo);
  const [width, height] = [COLUMNS * BLOCK, ROWS * BLOCK];
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);

  const grey = new Float64Array(COLUMNS * ROWS);
  for (let i = 0; i < data.length; i += 4) {
    const pixel = i / 4;
    const square = Math.floor(pixel / width / BLOCK) * COLUMNS + Math.floor((pixel % width) / BLOCK);
    grey[square] += data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
  }
  let hash = '';
  for (let row = 0; row < ROWS; row++) {
    for (let half = 0; half < 2; half++) {
      let bits = 0;
      for (let column = half * 4; column < half * 4 + 4; column++) {
        const square = row * COLUMNS + column;
        bits = bits * 2 + Number(grey[square] > grey[square + 1]);
      }
      hash += bits.toString(16);
    }
  }
  return hash;
}
