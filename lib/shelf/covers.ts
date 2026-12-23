import { albumCoverUrls, isOwnPhoto, type Album } from '../albums';
import { coverColours, type CoverColours } from './colour';
import { COVER_PIXELS, paintOnce, PictureCache, type Picture } from './paint';
import { randomFor } from './random';

const REMEMBERED_KEY = 'shelf-colours';
const MAX_REMEMBERED = 3000;
const LOADS_AT_ONCE = 4;
const SAMPLE_PIXELS = 24;
/** Spine colours for albums whose artwork hasn't loaded, or doesn't exist. */
const PLAIN_COLOURS = ['#2f4858', '#6b3f4c', '#4d5b3f', '#8a6a3f', '#3f3f5f', '#7a4a34', '#34605c', '#575360'];

export interface CoverStore {
  colours(album: Album): CoverColours;
  /** The artwork if it has loaded, asking for it if not. */
  picture(album: Album): Picture | undefined;
  /** Finds the spine colours of these albums in the background, in this order. */
  findColours(albums: Album[]): void;
  destroy(): void;
}

/** Older versions may have saved something else under this key, or storage may be blocked. */
function readRemembered(): Map<string, CoverColours> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(REMEMBERED_KEY) ?? '[]') as Array<[string, string, string]>;
    return new Map(saved.map(([url, main, accent]) => [url, { main, accent }]));
  } catch {
    return new Map();
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    // Reading colours from another site's image needs its permission, which the Cover Art Archive gives.
    if (new URL(url, window.location.href).origin !== window.location.origin) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Artwork did not load'));
    image.src = url;
  });
}

function drawSquare(c: CanvasDrawImage, image: HTMLImageElement, size: number) {
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  c.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
}

function readColours(image: HTMLImageElement): CoverColours {
  const canvas = Object.assign(document.createElement('canvas'), { width: SAMPLE_PIXELS, height: SAMPLE_PIXELS });
  const context = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  drawSquare(context, image, SAMPLE_PIXELS);
  return coverColours(context.getImageData(0, 0, SAMPLE_PIXELS, SAMPLE_PIXELS).data);
}

/** A colour only needs a small copy of the artwork. */
function smallUrls(album: Album): string[] {
  const { thumbnailUrl } = album.cover;
  const [best] = albumCoverUrls(album);
  const urls = albumCoverUrls(album).map((url) => url.replace(/\/front-500$/, '/front-250'));
  return best && isOwnPhoto(best) && thumbnailUrl && isOwnPhoto(thumbnailUrl) ? [thumbnailUrl, ...urls] : urls;
}

/** Some saved links are to small copies, which look soft once a sleeve faces you. */
const largeUrls = (album: Album) => albumCoverUrls(album).map((url) => url.replace(/\/front-250$/, '/front-500'));

async function firstThatLoads(urls: string[]): Promise<HTMLImageElement | undefined> {
  for (const url of urls) {
    try {
      return await loadImage(url);
    } catch {
      // Try the next place.
    }
  }
  return undefined;
}

const plainColours = ({ artist, title }: Album): CoverColours => ({
  main: PLAIN_COLOURS[Math.floor(randomFor(`${artist}/${title}`)() * PLAIN_COLOURS.length)],
  accent: '#f3efe6',
});

/** The colours found on an earlier visit to the shelf, or plain ones. */
export const rememberedColours = (album: Album): CoverColours =>
  readRemembered().get(albumCoverUrls(album)[0] ?? '') ?? plainColours(album);

export function createCoverStore(onChange: (album: Album) => void): CoverStore {
  const remembered = readRemembered();
  const pictures = new PictureCache(40);
  const asked = new Set<string>();
  const pictureJobs: Array<() => Promise<void>> = [];
  let colourJobs: Array<() => Promise<void>> = [];
  let running = 0;
  let isDestroyed = false;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  // The first URL changes when the user picks different artwork.
  const keyFor = (album: Album) => albumCoverUrls(album)[0] ?? '';

  function remember(album: Album, image: HTMLImageElement) {
    if (remembered.has(keyFor(album))) return;
    remembered.set(keyFor(album), readColours(image));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        const entries = [...remembered].slice(-MAX_REMEMBERED).map(([url, { main, accent }]) => [url, main, accent]);
        window.localStorage.setItem(REMEMBERED_KEY, JSON.stringify(entries));
      } catch {
        // They'll be worked out again next time.
      }
    }, 1000);
  }

  function work() {
    while (!isDestroyed && running < LOADS_AT_ONCE) {
      const job = pictureJobs.shift() ?? colourJobs.shift();
      if (!job) return;
      running++;
      void job()
        .catch(() => {})
        .finally(() => {
          running--;
          work();
        });
    }
  }

  function load(album: Album, urls: string[], use: (image: HTMLImageElement) => void) {
    return async () => {
      const image = await firstThatLoads(urls);
      if (!image || isDestroyed) return;
      use(image);
      onChange(album);
    };
  }

  return {
    colours(album) {
      return remembered.get(keyFor(album)) ?? plainColours(album);
    },
    picture(album) {
      const key = keyFor(album);
      const ready = pictures.peek(key);
      if (ready || !key) return ready;
      if (!asked.has(key)) {
        asked.add(key);
        const paint = load(album, largeUrls(album), (image) => {
          pictures.get(key, () => paintOnce(COVER_PIXELS, COVER_PIXELS, (c) => drawSquare(c, image, COVER_PIXELS)));
          remember(album, image);
          // It can be asked for again once newer pictures have pushed it out.
          asked.delete(key);
        });
        pictureJobs.push(paint);
        work();
      }
      return undefined;
    },
    findColours(albums) {
      colourJobs = albums
        .filter((album) => keyFor(album) && !remembered.has(keyFor(album)))
        .map((album) => load(album, smallUrls(album), (image) => remember(album, image)));
      work();
    },
    destroy() {
      isDestroyed = true;
    },
  };
}
