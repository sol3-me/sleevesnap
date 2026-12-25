import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const file = (path: string) => new URL(`../${path}`, import.meta.url);

type Icon = { src: string; sizes: string; type: string; purpose?: string };

const readManifest = () => {
  assert.ok(existsSync(file('public/manifest.webmanifest')), 'there is no manifest');
  return JSON.parse(readFileSync(file('public/manifest.webmanifest'), 'utf8'));
};

/** Width and height from the PNG's own header. */
const pngSize = (path: string) => {
  assert.ok(existsSync(file(path)), `${path} is missing`);
  const png = readFileSync(file(path));
  assert.equal(png.toString('latin1', 1, 4), 'PNG', `${path} is not a PNG`);
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
};

test('the page links to the manifest', () => {
  assert.match(readFileSync(file('index.html'), 'utf8'), /<link rel="manifest" href="\/manifest\.webmanifest"/);
});

test('the manifest has what browsers need to offer an install', () => {
  const manifest = readManifest();
  assert.equal(manifest.name, 'sleevesnap');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(!manifest.prefer_related_applications);
});

test('the manifest has ordinary icons at 192 and 512, and a maskable one', () => {
  const icons: Icon[] = readManifest().icons;
  const sizes = (purpose: string) => icons.filter((icon) => (icon.purpose ?? 'any') === purpose).map((icon) => icon.sizes);
  assert.deepEqual(sizes('any').sort(), ['192x192', '512x512']);
  assert.deepEqual(sizes('maskable'), ['512x512']);
});

test('every icon is a PNG of the size it claims', () => {
  for (const icon of readManifest().icons as Icon[]) {
    assert.equal(icon.type, 'image/png');
    assert.equal(pngSize(`public${icon.src}`), icon.sizes);
  }
});

test('iPhones get a home screen icon', () => {
  assert.match(readFileSync(file('index.html'), 'utf8'), /<link rel="apple-touch-icon" href="\/icons\/apple-touch-icon\.png"/);
  assert.equal(pngSize('public/icons/apple-touch-icon.png'), '180x180');
});

test('the service worker only steps in for covers, so a deploy is never hidden by an old copy', () => {
  const listeners: Record<string, (event: unknown) => void> = {};
  const self = {
    location: { origin: 'https://sleevesnap.test' },
    addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] = listener),
  };
  const cached = async () => ({ match: async () => 'cover' });
  vm.runInNewContext(readFileSync(file('public/sw.js'), 'utf8'), { self, URL, caches: { open: cached } });

  const stepsIn = (path: string, method = 'GET') => {
    let answered = false;
    const request = { method, url: new URL(path, self.location.origin).href };
    listeners.fetch({ request, respondWith: () => (answered = true) });
    return answered;
  };

  assert.equal(stepsIn('/covers/abc.jpg'), true);
  assert.equal(stepsIn('/'), false);
  assert.equal(stepsIn('/assets/index-abc123.js'), false);
  assert.equal(stepsIn('/manifest.webmanifest'), false);
  assert.equal(stepsIn('/api/collection'), false);
  assert.equal(stepsIn('/api/scan', 'POST'), false);
  assert.equal(stepsIn('https://identitytoolkit.googleapis.com/v1/accounts'), false);
});
