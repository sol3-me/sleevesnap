import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { useStraightening } from '../hooks/useStraightening';
import { StraightenToggle } from './StraightenToggle';

const setStorage = (value: unknown) => Object.defineProperty(globalThis, 'window', { value, configurable: true });
afterEach(() => setStorage(undefined));

function Camera() {
  const [isOn, setIsOn] = useStraightening();
  return <StraightenToggle isOn={isOn} onChange={setIsOn} />;
}
const remembering = (saved: string | null) => {
  setStorage({ localStorage: { getItem: () => saved } });
  return renderToStaticMarkup(<Camera />);
};

test('straightening starts on, and says so', () => {
  const html = remembering(null);
  assert.match(html, /Straighten/);
  assert.match(html, /aria-pressed="true"/);
});

test('switching it off is remembered on this device', () => {
  assert.match(remembering('off'), /aria-pressed="false"/);
  assert.match(remembering('on'), /aria-pressed="true"/);
});

test('it stays on when the browser blocks storage', () => {
  setStorage({ get localStorage() { throw new Error('blocked'); } });
  assert.match(renderToStaticMarkup(<Camera />), /aria-pressed="true"/);
});
