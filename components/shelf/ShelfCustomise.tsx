import { useEffect } from 'react';
import { ALBUM_GROUPINGS } from '../../lib/albums';
import { groupingOf, groupingSettings } from '../../lib/shelf/arrange';
import { loadThemeFont, themeFont } from '../../lib/shelf/fonts';
import {
  DECORATIONS,
  DIVIDER_COLOURS,
  GAPS,
  PATTERNS,
  PLAYERS,
  SLEEVE_PLACES,
  SPEEDS,
  THEMES,
  WALL_COLOURS,
  WAYS_TO_BROWSE,
  WOODS,
  type ShelfTheme,
} from '../../lib/shelf/looks';
import { PER_SHELF, themeLook, type ShelfSettings } from '../../lib/shelf/settings';
import { chipClass, Chips, Choice, Colours, Panel, Slider, Toggle } from './controls';

interface ShelfCustomiseProps {
  shelf: ShelfSettings;
  change: (update: Partial<ShelfSettings>) => void;
  onHide: () => void;
}

export function ShelfCustomise({ shelf, change, onHide }: ShelfCustomiseProps) {
  // Each style's name is written in its own font.
  useEffect(() => {
    for (const theme of Object.keys(THEMES) as ShelfTheme[]) void loadThemeFont(theme);
  }, []);

  return (
    <div className="mt-4 space-y-3">
      <div className="grid items-start gap-3 md:grid-cols-2">
        <Panel title="Style">
          <Chips
            label="Style"
            options={named(THEMES)}
            value={shelf.theme}
            fontFor={themeFont}
            onChange={(theme) => change({ ...themeLook(theme), picks: {} })}
          />
          <Choice label="Shelf" options={named(WOODS)} value={shelf.wood} onChange={(wood) => change({ wood })} />
          <Choice label="Wall" options={PATTERNS} value={shelf.pattern} onChange={(pattern) => change({ pattern })} />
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
          <Choice
            label="Group by"
            options={ALBUM_GROUPINGS}
            value={groupingOf(shelf)}
            onChange={(grouping) => change(groupingSettings(grouping))}
          />
          <Colours
            label="Divider colour"
            colours={DIVIDER_COLOURS}
            value={shelf.dividerColour}
            onChange={(dividerColour) => change({ dividerColour, dividers: true })}
          />
          <Choice
            label="Browse with"
            options={WAYS_TO_BROWSE}
            value={shelf.dividers ? shelf.browse : 'spines'}
            onChange={(browse) => change(browse === 'tabs' ? { browse, dividers: true } : { browse })}
          />
          <div className="mt-2">
            <Toggle label="Leaning records" isOn={shelf.leaning} onChange={(leaning) => change({ leaning })} />
          </div>
        </Panel>

        <Panel title="Record player">
          <Chips label="Record player" options={PLAYERS} value={shelf.player} onChange={(player) => change({ player })} />
          <Choice label="Show the sleeve" options={SLEEVE_PLACES} value={shelf.sleeve} onChange={(sleeve) => change({ sleeve })} />
        </Panel>

        <Panel title="Decorations">
          <div className="mb-2">
            <Toggle label="Show decorations" isOn={shelf.decorations} onChange={(decorations) => change({ decorations })} />
          </div>
          {shelf.decorations && (
            <>
              <Choice
                label="Choose from"
                options={{ auto: 'My music taste', ...named(DECORATIONS) }}
                value={shelf.decorFrom}
                onChange={(decorFrom) => change({ decorFrom, picks: {} })}
              />
              <Choice label="Gaps" options={GAPS} value={shelf.gaps} onChange={(gaps) => change({ gaps })} />
              <p className="mb-3 mt-1 text-xs text-gray-500">Tap any decoration on the shelf to swap it.</p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={chipClass(false)} onClick={() => change({ decorSeed: shelf.decorSeed + 1, picks: {} })}>
                  Shuffle decorations
                </button>
                <button
                  type="button"
                  className={chipClass(false)}
                  onClick={() => change({ gapSeed: shelf.gapSeed + 1, gaps: shelf.gaps === 'none' ? 'mix' : shelf.gaps })}
                >
                  Move the gaps
                </button>
              </div>
            </>
          )}
        </Panel>

        <Panel title="Movement">
          <Slider
            label={SPEEDS[shelf.speed - 1]}
            min={1}
            max={SPEEDS.length}
            step={1}
            value={shelf.speed}
            onChange={(speed) => change({ speed })}
          />
          <div className="mt-2">
            <Toggle label="Spin the record" isOn={shelf.spinning} onChange={(spinning) => change({ spinning })} />
          </div>
        </Panel>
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
