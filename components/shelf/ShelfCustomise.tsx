import { useEffect } from 'react';
import type { Album } from '../../lib/albums';
import { loadThemeFont, themeFont } from '../../lib/shelf/fonts';
import {
  DECORATIONS,
  DIVIDER_COLOURS,
  DIVIDERS,
  GAPS,
  PATTERNS,
  PLAYERS,
  SLEEVE_PLACES,
  SPEEDS,
  THEMES,
  VINYL_COLOURS,
  VINYL_KINDS,
  WALL_COLOURS,
  WOODS,
  type ShelfTheme,
} from '../../lib/shelf/looks';
import { PER_SHELF, PLAIN_VINYL, themeLook, type ShelfSettings, type VinylLook } from '../../lib/shelf/settings';

const CHIP = 'min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors';
const chipClass = (isOn: boolean) =>
  `${CHIP} ${isOn ? 'border-vinyl-accent bg-vinyl-accent text-vinyl-950' : 'border-white/10 bg-white/5 text-white hover:bg-white/10'}`;

interface ShelfCustomiseProps {
  shelf: ShelfSettings;
  change: (update: Partial<ShelfSettings>) => void;
  /** The record in front, whose vinyl can be changed. */
  album?: Album;
  onHide: () => void;
}

export function ShelfCustomise({ shelf, change, album, onHide }: ShelfCustomiseProps) {
  // Each style's name is written in its own font.
  useEffect(() => {
    for (const theme of Object.keys(THEMES) as ShelfTheme[]) void loadThemeFont(theme);
  }, []);

  const vinyl = (album && shelf.vinyl[album.id]) ?? PLAIN_VINYL;
  const press = (update: Partial<VinylLook>) =>
    album && change({ vinyl: { ...shelf.vinyl, [album.id]: { ...vinyl, ...update } } });
  const hasTwoColours = vinyl.kind !== 'solid' && vinyl.kind !== 'clear';

  return (
    <div className="mt-6 space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <Switch
          label="Just the records"
          detail="Hides the player, decorations, gaps and wall pattern. Your choices are kept for when you want them back."
          isOn={shelf.justRecords}
          onChange={(justRecords) => change({ justRecords })}
        />
        <Switch
          label="Dividers"
          detail="Files your records in order, with a tab in front of each letter or decade."
          isOn={shelf.dividers}
          onChange={(dividers) => change({ dividers })}
        />
      </div>

      <div className="grid items-start gap-3 md:grid-cols-2">
        <Panel title="Style">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {(Object.keys(THEMES) as ShelfTheme[]).map((theme) => (
              <button
                key={theme}
                type="button"
                aria-pressed={shelf.theme === theme}
                className={chipClass(shelf.theme === theme)}
                style={{ fontFamily: themeFont(theme) }}
                onClick={() => change({ ...themeLook(theme), picks: {} })}
              >
                {THEMES[theme].name}
              </button>
            ))}
          </div>
          <Choice label="Shelf" options={named(WOODS)} value={shelf.wood} onChange={(wood) => change({ wood })} />
          {!shelf.justRecords && (
            <Choice label="Wall" options={PATTERNS} value={shelf.pattern} onChange={(pattern) => change({ pattern })} />
          )}
          <Colours label="Wall colour" colours={WALL_COLOURS} value={shelf.wall} onChange={(wall) => change({ wall })} />
        </Panel>

        <Panel title="Shelves">
          <Slider
            label={`About ${shelf.perShelf} per shelf`}
            {...PER_SHELF}
            value={shelf.perShelf}
            onChange={(perShelf) => change({ perShelf })}
          />
          <p className="mb-2 text-xs text-gray-500">Phones show half as many, so you can still read the spines.</p>
          {shelf.dividers && (
            <>
              <Choice label="Divide by" options={DIVIDERS} value={shelf.dividersBy} onChange={(dividersBy) => change({ dividersBy })} />
              <Colours
                label="Divider colour"
                colours={DIVIDER_COLOURS}
                value={shelf.dividerColour}
                onChange={(dividerColour) => change({ dividerColour })}
              />
            </>
          )}
          {!shelf.justRecords && (
            <>
              <Choice label="Gaps" options={GAPS} value={shelf.gaps} onChange={(gaps) => change({ gaps })} />
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  className={chipClass(false)}
                  onClick={() => change({ gapSeed: shelf.gapSeed + 1, gaps: shelf.gaps === 'none' ? 'mix' : shelf.gaps })}
                >
                  Move the gaps
                </button>
                <Toggle label="Leaning records" isOn={shelf.leaning} onChange={(leaning) => change({ leaning })} />
              </div>
            </>
          )}
        </Panel>

        {!shelf.justRecords && (
          <Panel title="Record player">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(Object.keys(PLAYERS) as Array<ShelfSettings['player']>).map((player) => (
                <button
                  key={player}
                  type="button"
                  aria-pressed={shelf.player === player}
                  className={chipClass(shelf.player === player)}
                  onClick={() => change({ player })}
                >
                  {PLAYERS[player]}
                </button>
              ))}
            </div>
            <Choice label="Show the sleeve" options={SLEEVE_PLACES} value={shelf.sleeve} onChange={(sleeve) => change({ sleeve })} />
          </Panel>
        )}

        {!shelf.justRecords && (
          <Panel title="Decorations">
            <Choice
              label="Choose from"
              options={{ auto: 'My music taste', ...named(DECORATIONS) }}
              value={shelf.decorFrom}
              onChange={(decorFrom) => change({ decorFrom, picks: {}, decorations: true })}
            />
            <p className="mb-3 text-xs text-gray-500">Tap any decoration on the shelf to swap it.</p>
            <div className="flex flex-wrap gap-1.5">
              <Toggle label="Show decorations" isOn={shelf.decorations} onChange={(decorations) => change({ decorations })} />
              <button
                type="button"
                className={chipClass(false)}
                onClick={() => change({ decorSeed: shelf.decorSeed + 1, picks: {}, decorations: true })}
              >
                Shuffle decorations
              </button>
            </div>
          </Panel>
        )}

        <Panel title="Movement">
          <Slider
            label={SPEEDS[shelf.speed - 1]}
            min={1}
            max={SPEEDS.length}
            step={1}
            value={shelf.speed}
            onChange={(speed) => change({ speed })}
          />
          {!shelf.justRecords && (
            <div className="mt-2">
              <Toggle label="Spin the record" isOn={shelf.spinning} onChange={(spinning) => change({ spinning })} />
            </div>
          )}
        </Panel>

        {album && (
          <Panel title={`Vinyl for “${album.title}”`}>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(Object.keys(VINYL_KINDS) as Array<VinylLook['kind']>).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={vinyl.kind === kind}
                  className={chipClass(vinyl.kind === kind)}
                  onClick={() => press({ kind })}
                >
                  {VINYL_KINDS[kind]}
                </button>
              ))}
            </div>
            <Colours label="Main colour" colours={VINYL_COLOURS} value={vinyl.main} onChange={(main) => press({ main })} />
            {hasTwoColours && (
              <Colours label="Second colour" colours={VINYL_COLOURS} value={vinyl.second} onChange={(second) => press({ second })} />
            )}
          </Panel>
        )}
      </div>

      <button type="button" className={chipClass(false)} onClick={onHide}>
        Hide the shelf
      </button>
    </div>
  );
}

function named<Key extends string>(options: Record<Key, { name: string }>): Record<Key, string> {
  return Object.fromEntries(Object.entries<{ name: string }>(options).map(([key, { name }]) => [key, name])) as Record<Key, string>;
}

function Panel({ title, children }: { title: string; children?: any }) {
  return (
    <section className="min-w-0 rounded-2xl border border-white/5 bg-vinyl-800 p-4">
      <h3 className="mb-3 truncate text-base font-semibold text-white">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children?: any }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 py-1.5 text-sm text-gray-400">
      <span>{label}</span>
      {children}
    </div>
  );
}

function Switch({ label, detail, isOn, onChange }: { label: string; detail: string; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      onClick={() => onChange(!isOn)}
      className="flex items-center gap-4 rounded-2xl border border-white/5 bg-vinyl-800 p-4 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-white">{label}</span>
        <span className="mt-1 block text-sm text-gray-400">{detail}</span>
      </span>
      <span className={`flex h-8 w-14 shrink-0 rounded-full p-1 transition-colors ${isOn ? 'bg-vinyl-accent' : 'bg-white/15'}`}>
        <span className={`h-6 w-6 rounded-full bg-white transition-transform ${isOn ? 'translate-x-6' : ''}`} />
      </span>
    </button>
  );
}

function Toggle({ label, isOn, onChange }: { label: string; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <button type="button" aria-pressed={isOn} className={chipClass(isOn)} onClick={() => onChange(!isOn)}>
      {label}
    </button>
  );
}

function Choice<Key extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<Key, string>;
  value: Key;
  onChange: (key: Key) => void;
}) {
  return (
    <Row label={label}>
      <select
        aria-label={label}
        value={value}
        onChange={(event: { target: { value: string } }) => onChange(event.target.value as Key)}
        className="min-h-11 w-full rounded-full border border-white/10 bg-white/5 px-4 text-sm font-medium text-white [&>option]:bg-vinyl-900"
      >
        {(Object.entries(options) as Array<[Key, string]>).map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </Row>
  );
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <Row label={label}>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event: { target: HTMLInputElement }) => onChange(event.target.valueAsNumber)}
        className="h-11 w-full accent-vinyl-accent"
      />
    </Row>
  );
}

function Colours({
  label,
  colours,
  value,
  onChange,
}: {
  label: string;
  colours: string[];
  value: string;
  onChange: (colour: string) => void;
}) {
  return (
    <Row label={label}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {colours.map((colour) => (
          <button
            key={colour}
            type="button"
            aria-label={`${label} ${colour}`}
            aria-pressed={value === colour}
            onClick={() => onChange(colour)}
            className={`h-9 w-9 rounded-full border-2 ${value === colour ? 'border-white ring-2 ring-vinyl-accent' : 'border-white/25'}`}
            style={{ backgroundColor: colour }}
          />
        ))}
      </div>
    </Row>
  );
}
