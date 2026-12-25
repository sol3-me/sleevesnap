import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = read('index.css');

type Rgb = [number, number, number];
const WHITE: Rgb = [255, 255, 255];

const surface = (shade: number): Rgb => {
  const hex = css.match(new RegExp(`--color-vinyl-${shade}: #([0-9a-f]{6})`))![1];
  return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
};
const utility = (name: string) => css.match(new RegExp(`@utility ${name} \\{([^}]*)\\}`))?.[1] ?? '';

const over = (top: Rgb, alpha: number, base: Rgb) => top.map((c, i) => c * alpha + base[i] * (1 - alpha)) as Rgb;
const luminance = (colour: Rgb) => {
  const [r, g, b] = colour.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

test('the page says it is already dark, so browsers do not turn white buttons black', () => {
  assert.match(read('index.html'), /<meta name="color-scheme" content="dark"/);
});

test('the outline of a quiet button stands out from every surface it sits on', () => {
  const alpha = Number(utility('btn-quiet').match(/border-white\/(\d+)/)?.[1]) / 100;
  for (const shade of [950, 900, 850, 800]) {
    const base = surface(shade);
    const ratio = contrast(over(WHITE, alpha, base), base);
    // WCAG 1.4.11 asks for 3:1 around controls.
    assert.ok(ratio >= 3, `${ratio.toFixed(2)}:1 on vinyl-${shade}`);
  }
});

test('buttons that remove a record or the collection are red before they are hovered', () => {
  assert.match(utility('btn-danger'), /(^|\s)text-red-\d+/);
  assert.match(utility('btn-danger'), /(^|\s)border-red-\d+/);
  for (const [path, label] of [
    ['views/AlbumView.tsx', 'Remove from collection'],
    ['views/SettingsView.tsx', 'Clear collection'],
  ]) {
    const button = read(path).split('<button').find((part) => part.split('</button>')[0].includes(label));
    assert.match(button ?? '', /className="[^"]*\bbtn-danger\b/, label);
  }
});
