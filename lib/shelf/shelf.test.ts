import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type { VinylRecord } from '../../types';
import { arrangeAlbums, NATURAL_DIRECTION, sortAlbums, toAlbums } from '../albums';
import { arrangeShelf, groupingOf, groupingSettings, shelfLabel, tabStops } from './arrange';
import { ORNAMENTS, PLAYER_ART } from './artwork';
import { buildBookcase } from './bookcase';
import { coverColours, isLight } from './colour';
import { chooseDecorations, decorationsForGenres } from './decorate';
import { DECORATIONS } from './looks';
import { openSleeve, VINYL_OUT } from './openSleeve';
import { pressingDetails, toPressings } from './pressings';
import { DEFAULT_SHELF_SETTINGS, readShelfSettings, shownSettings } from './settings';
import { followBack, whenIdle } from './stepBack';

const album = (artist: string, title = 'Untitled', year?: string) => {
  const record: VinylRecord = { id: `${artist}/${title}`, artist, title, year, dateAdded: 1 };
  return toAlbums([record])[0];
};
const byName = { sort: 'artist', direction: 'asc' } as const;
const byArtist = { dividers: true, dividersBy: 'artist' } as const;
const shelved = (artists: string[]) => {
  const { albums, dividers } = arrangeShelf(sortAlbums(artists.map((artist) => album(artist)), byName), byArtist, byName);
  return albums.map((owned, index) => [dividers.get(index) ?? '', owned.artist]);
};

// ---- Dividers

test('A to Z dividers stand in front of the first artist under each letter', () => {
  assert.deepEqual(shelved(['Blur', 'ABBA', 'Beck', 'Air', 'Cher']), [
    ['A', 'ABBA'],
    ['', 'Air'],
    ['B', 'Beck'],
    ['', 'Blur'],
    ['C', 'Cher'],
  ]);
});

test('The Beatles are filed under B', () => {
  assert.deepEqual(shelved(['The Beatles', 'The The', 'Beck']), [
    ['B', 'The Beatles'],
    ['', 'Beck'],
    ['T', 'The The'],
  ]);
});

test('accented letters share a divider with the plain one', () => {
  assert.deepEqual(shelved(['Édith Piaf', 'Eels', 'Ørsted', 'Oasis', 'elbow']).map(([divider]) => divider), ['E', '', '', 'O', '']);
});

test('numbers, symbols and other alphabets share one divider at the end', () => {
  const result = shelved(['2Pac', 'Кино', 'ABBA', '!!!', '坂本龍一', 'ZZ Top']);
  assert.deepEqual(result.map(([divider]) => divider), ['A', 'Z', '#', '', '', '']);
});

test('the shelf and the covers are grouped and sorted the same way', () => {
  const owned = [album('Blur', '13', '1999'), album('Beck', 'Guero', '2005'), album('Blur', 'Leisure', '1991'), album('ABBA', 'Arrival', '1976'), album('Beck', 'Odelay')];
  for (const grouping of ['none', 'artist', 'decade'] as const) {
    for (const sort of ['added', 'title', 'artist', 'year'] as const) {
      for (const direction of ['asc', 'desc'] as const) {
        const order = { sort, direction };
        const sections = arrangeAlbums(owned, grouping, order);
        const { albums, dividers } = arrangeShelf(sortAlbums(owned, order), groupingSettings(grouping), order);
        assert.deepEqual(albums, sections.flatMap((section) => section.albums), `${grouping} by ${sort} ${direction}`);
        assert.deepEqual([...dividers.values()], sections.map(({ tab }) => tab).filter(Boolean));
      }
    }
  }
});

test('choosing a grouping changes the dividers, and turning them off keeps the last one', () => {
  assert.deepEqual(groupingSettings('decade'), { dividers: true, dividersBy: 'decade' });
  assert.deepEqual(groupingSettings('none'), { dividers: false });
  assert.equal(groupingOf({ dividers: true, dividersBy: 'decade' }), 'decade');
  assert.equal(groupingOf({ dividers: false, dividersBy: 'decade' }), 'none');
});

test('decade dividers go in date order with unknown years last', () => {
  const { albums, dividers } = arrangeShelf(
    [album('A', 'a'), album('B', 'b', '1994'), album('C', 'c', '1971'), album('D', 'd', '1990'), album('E', 'e', '2004')],
    { dividers: true, dividersBy: 'decade' },
    { sort: 'added', direction: NATURAL_DIRECTION.added },
  );
  assert.deepEqual(albums.map((owned) => owned.year), ['1971', '1994', '1990', '2004', undefined], 'in the order given inside a decade');
  assert.deepEqual([...dividers], [[0, '70s'], [1, '90s'], [3, '00s'], [4, '?']]);
});

test('with dividers off, albums stay in the order they were given', () => {
  const given = [album('Cher'), album('ABBA'), album('Blur')];
  const { albums, dividers } = arrangeShelf(given, { dividers: false, dividersBy: 'artist' }, byName);
  assert.deepEqual(albums, given);
  assert.equal(dividers.size, 0);
});

const letters = new Map([[0, 'A'], [3, 'B'], [4, 'C']]);

test('each divider tab goes to the first record behind it', () => {
  assert.deepEqual(tabStops(letters, 6, -1), [
    { text: 'A', place: 0, isEmpty: false },
    { text: 'B', place: 3, isEmpty: false },
    { text: 'C', place: 4, isEmpty: false },
  ]);
});

test('tabs allow for the record that is on the player', () => {
  assert.deepEqual(tabStops(letters, 6, 0).map(({ place }) => place), [0, 2, 3]);
  assert.deepEqual(tabStops(letters, 6, 3).map(({ isEmpty }) => isEmpty), [false, true, false], 'the only B is playing');
  assert.deepEqual(tabStops(letters, 5, 4).map(({ isEmpty }) => isEmpty), [false, false, true], 'the only C is playing');
});

test('a shelf is named after the dividers its records are behind', () => {
  assert.equal(shelfLabel(letters, 0, 3), 'A');
  assert.equal(shelfLabel(letters, 1, 6), 'A to C');
  assert.equal(shelfLabel(letters, 4, 6), 'C');
  assert.equal(shelfLabel(new Map(), 0, 6), '');
});

// ---- Looking inside

test('an opened sleeve never covers the player, and all of it fits on the stage', () => {
  for (const width of [320, 390, 599, 700, 760, 1000, 1400]) {
    for (const windowHeight of [560, 844, 1200]) {
      const { page, isStacked, left, top, height, playerRoom } = openSleeve(width, windowHeight, true);
      const where = `${width}x${windowHeight}`;
      assert.ok(page >= 150, `${where}: pages are big enough to read`);
      assert.ok(playerRoom >= 90, `${where}: the player can be seen`);
      assert.ok(left >= playerRoom, `${where}: the sleeve starts after the player`);
      assert.ok(left + page * (isStacked ? 1 : 2) <= width, `${where}: fits across`);
      assert.ok(top >= 0 && top + page * (isStacked ? 2 : 1) <= height, `${where}: fits down`);
    }
  }
});

test('a sleeve opens like a book, or upwards where there is no room for two pages', () => {
  assert.equal(openSleeve(1000, 900, true).isStacked, false);
  assert.equal(openSleeve(390, 844, true).isStacked, true);
});

test('an opened sleeve is level with the player when the shelf is bigger', () => {
  const small = openSleeve(1000, 900, true, 280);
  const big = openSleeve(1000, 900, true, 560);
  assert.equal(big.height, 560, 'the stage stays as it was');
  assert.equal(big.top, (560 - big.page) / 2);
  assert.ok(small.height > 280, 'a small stage grows to fit it');
  assert.equal(small.top, (small.height - small.page) / 2);
});

test('a record that is not on the player opens in the middle', () => {
  assert.equal(openSleeve(1000, 900, false).playerRoom, 0);
});

test('its vinyl sticks out on the right, and the two are centred together', () => {
  for (const width of [320, 390, 700, 1000, 1400]) {
    const { page, isStacked, left, top, height } = openSleeve(width, 844, false);
    const across = page * ((isStacked ? 1 : 2) + VINYL_OUT);
    assert.ok(VINYL_OUT > 0.3);
    assert.ok(left >= 0 && Math.abs(left - (width - left - across)) < 1, `${width}: as much space on both sides`);
    assert.ok(page >= 150, `${width}: pages are big enough to read`);
    assert.ok(top + page * (isStacked ? 2 : 1) <= height);
  }
});

// ---- The bookcase

const shelf = { perShelf: 50, gaps: 'mix', gapSeed: 5, leaning: true } as const;
const gapsIn = (count: number, settings: Parameters<typeof buildBookcase>[1], isPhone: boolean) =>
  buildBookcase(count, settings, isPhone).rows.map((row) => {
    const gaps = row.ornaments.filter(({ key }) => key.endsWith(':gap'));
    assert.ok(gaps.length <= 1, 'a shelf never has two gaps');
    return gaps.length ? gaps[0].before - row.start : null;
  });

test('every album gets one place, in order, inside the shelf', () => {
  for (const isPhone of [false, true]) {
    for (const count of [1, 2, 8, 49, 50, 51, 120, 400]) {
      const { rows, spines, inner } = buildBookcase(count, shelf, isPhone);
      assert.equal(spines.length, count);
      assert.equal(rows[0]?.start, 0);
      assert.equal(rows.at(-1)?.end, count);
      rows.slice(1).forEach((row, index) => assert.equal(row.start, rows[index].end));
      for (const { x } of spines) assert.ok(x >= 0 && x <= inner, `${x} fits in ${inner}`);
    }
  }
});

test('gaps never line up on neighbouring shelves, and only repeat once every spot is used', () => {
  let shelvesWithGaps = 0;
  for (const isPhone of [false, true]) {
    for (let gapSeed = 1; gapSeed <= 200; gapSeed++) {
      const spots = gapsIn(400, { ...shelf, gapSeed }, isPhone).filter((spot) => spot !== null);
      spots.slice(1).forEach((spot, index) => assert.notEqual(spot, spots[index]));
      if (!isPhone) assert.equal(new Set(spots).size, spots.length);
      shelvesWithGaps += spots.length;
    }
  }
  assert.ok(shelvesWithGaps > 0);
});

test('some shelves have no gap, unless every shelf should', () => {
  assert.ok(gapsIn(400, shelf, false).slice(0, -1).includes(null));
  assert.ok(!gapsIn(400, { ...shelf, gaps: 'all' }, false).slice(0, -1).includes(null));
  assert.deepEqual(gapsIn(150, { ...shelf, gaps: 'none' }, false), [null, null, null]);
});

test('adding albums leaves full shelves exactly as they were', () => {
  const placed = (count: number) => {
    const { rows, spines } = buildBookcase(count, shelf, false);
    assert.ok(rows.length > 2, 'the first two shelves are full');
    const { end } = rows[1];
    return { ends: rows.slice(0, 2).map((row) => row.end), spines: spines.slice(0, end) };
  };
  assert.equal(placed(200).ends.length, 2);
  assert.deepEqual(placed(201), placed(200));
});

test('shelves on a phone hold half as many, so spines stay readable', () => {
  const noGaps = { ...shelf, gaps: 'none' } as const;
  assert.equal(buildBookcase(100, noGaps, false).rows.length, 2);
  assert.equal(buildBookcase(100, noGaps, true).rows.length, 4);
});

test('a few records get a small bookcase, which grows with the collection until it is full size', () => {
  for (const isPhone of [false, true]) {
    const widths = Array.from({ length: 60 }, (_, index) => buildBookcase(index + 1, shelf, isPhone).inner);
    const fullSize = buildBookcase(400, shelf, isPhone).inner;
    widths.slice(1).forEach((width, index) => assert.ok(width >= widths[index], 'it never shrinks'));
    assert.ok(widths[2] < fullSize * (isPhone ? 0.85 : 0.6), `3 records get ${widths[2]} of ${fullSize}`);
    assert.equal(widths[49], fullSize);
  }
});

test('a small bookcase has space for an open sleeve beside its records', () => {
  for (const count of [1, 5, 10, 20, 27]) {
    const { inner, rows } = buildBookcase(count, shelf, false);
    assert.equal(rows.length, 1);
    assert.ok(inner - count * 16 >= 330, `${count} records leave ${inner - count * 16}`);
  }
});

test('a few records stand together, with any decoration after them', () => {
  for (const isPhone of [false, true]) {
    for (let gapSeed = 1; gapSeed <= 50; gapSeed++) {
      for (const count of [1, 3, 10]) {
        const [{ ornaments }] = buildBookcase(count, { ...shelf, gapSeed }, isPhone).rows;
        assert.ok(ornaments.every(({ before }) => before === count), `${count} records are split up`);
      }
    }
  }
});

test('a bookcase is never wider than the records per shelf someone chose', () => {
  assert.equal(buildBookcase(3, { ...shelf, perShelf: 20 }, false).inner, buildBookcase(400, { ...shelf, perShelf: 20 }, false).inner);
});

test('records only lean when leaning is on', () => {
  const tilts = (leaning: boolean) => buildBookcase(30, { ...shelf, leaning }, false).spines.filter(({ tilt }) => tilt > 0).length;
  assert.ok(tilts(true) > 0);
  assert.equal(tilts(false), 0);
});

// ---- Decorations

test('genres map to the closest style, and the living room when there is none', () => {
  assert.equal(decorationsForGenres(['progressive metal', 'rock']), 'metal');
  assert.equal(decorationsForGenres(['deep house']), 'electronic');
  assert.equal(decorationsForGenres(['soul']), 'jazz');
  assert.equal(decorationsForGenres(['baroque']), 'classical');
  assert.equal(decorationsForGenres(['synth-pop', 'pop']), 'electronic');
  assert.equal(decorationsForGenres(['dance-pop']), 'pop');
  assert.equal(decorationsForGenres(['alternative rock', 'electronic']), 'rock');
  assert.equal(decorationsForGenres(['symphonic metal']), 'metal');
  assert.equal(decorationsForGenres(['spoken word', 'folk']), 'living');
  assert.equal(decorationsForGenres([]), 'living');
  assert.equal(decorationsForGenres(undefined), 'living');
});

const spots = Array.from({ length: 40 }, (_, index) => `${index}:gap`);
const auto = { decorFrom: 'auto', decorSeed: 3, picks: {} } as const;
const METAL: readonly string[] = DECORATIONS.metal.items;
const share = (chosen: Map<string, string>) => [...chosen.values()].filter((key) => METAL.includes(key)).length / chosen.size;

test("decorations follow the collection's genres as it grows", () => {
  const metal = (count: number) => share(chooseDecorations(spots, Array.from({ length: count }, () => ['heavy metal']), auto));
  assert.equal(metal(5), 0);
  assert.ok(metal(200) > 0.6);
});

test('decorations can come from one style whatever the collection holds', () => {
  assert.equal(share(chooseDecorations(spots, [['jazz']], { ...auto, decorFrom: 'metal' })), 1);
});

test('a decoration the user swapped in stays, and unknown ones are ignored', () => {
  const chosen = chooseDecorations(spots, [['jazz']], { ...auto, picks: { '3:gap': 'skull', '4:gap': 'nonsense' } });
  assert.equal(chosen.get('3:gap'), 'skull');
  assert.ok(chosen.get('4:gap'));
  assert.notEqual(chosen.get('4:gap'), 'nonsense');
});

test('every style has six decorations, all of them drawn', () => {
  for (const [style, { items }] of Object.entries(DECORATIONS)) {
    assert.equal(new Set(items).size, 6, style);
    for (const item of items) assert.ok(Object.hasOwn(ORNAMENTS, item), `${style}: ${item}`);
  }
});

test('decorations and players share one flat style, with no gradients', () => {
  const players = Object.entries(PLAYER_ART).map(([name, { back, front }]) => [name, back + front] as const);
  const ornaments = Object.entries(ORNAMENTS).map(([name, [, , svg]]) => [name, svg] as const);
  assert.deepEqual([...players, ...ornaments].filter(([, svg]) => /gradient/i.test(svg)).map(([name]) => name), []);
});

test('the same decorations come back on every visit', () => {
  assert.equal(chooseDecorations(spots, [['jazz']], auto).size, spots.length);
  assert.deepEqual(chooseDecorations(spots, [['jazz']], auto), chooseDecorations(spots, [['jazz']], auto));
});

// ---- Settings

test('someone who has changed nothing gets the living room with A to Z dividers', () => {
  const settings = readShelfSettings(null);
  assert.equal(settings.theme, 'living');
  assert.equal(settings.player, 'classic');
  assert.equal(settings.perShelf, 50);
  assert.equal(settings.speed, 5);
  assert.equal(settings.dividers, true);
  assert.equal(settings.dividersBy, 'artist');
  assert.equal(settings.playing, null);
});

test('saved choices are kept and anything unusable falls back to the default', () => {
  const settings = readShelfSettings({
    theme: 'metal',
    wood: 'cardboard',
    wall: 'url(evil)',
    perShelf: 5000,
    speed: 'fast',
    dividers: false,
    player: 'toString',
    playing: 'album-1',
    extra: 'ignored',
  });
  assert.equal(settings.theme, 'metal');
  assert.equal(settings.wood, 'ply');
  assert.equal(settings.wall, '#a9dad4');
  assert.equal(settings.perShelf, 80);
  assert.equal(settings.speed, 5);
  assert.equal(settings.dividers, false);
  assert.equal(settings.player, 'classic');
  assert.equal(settings.playing, 'album-1');
  assert.ok(!('extra' in settings));
});

test('turning decorations off takes away the decorations and their gaps, and nothing else', () => {
  const settings = { ...readShelfSettings(null), decorations: false, playing: 'album-1', pattern: 'dots' as const };
  assert.deepEqual(shownSettings(settings), { ...settings, gaps: 'none' });
  assert.equal(shownSettings({ ...settings, decorations: true }).gaps, 'mix', 'the gaps come back with them');
  assert.ok(!('justRecords' in settings), 'one switch, not two');
});

test('there is always a player', () => {
  assert.equal(readShelfSettings({ player: 'none' }).player, 'classic');
});

test('the shelf starts with the strip of spines, and remembers a change to divider tabs', () => {
  assert.equal(readShelfSettings(null).browse, 'spines');
  assert.equal(readShelfSettings({ browse: 'tabs' }).browse, 'tabs');
  assert.equal(readShelfSettings({ browse: 'arrows' }).browse, 'spines');
});

test('the shelf starts compact and remembers being expanded', () => {
  assert.equal(readShelfSettings(null).expanded, false);
  assert.equal(readShelfSettings({ expanded: true }).expanded, true);
});

test('the pocket player can be picked', () => {
  assert.equal(readShelfSettings({ player: 'pocket' }).player, 'pocket');
});

// ---- Pressings

const pressing = (id: string, more: Partial<VinylRecord> = {}): VinylRecord => ({
  id,
  artist: 'Queens of the Stone Age',
  title: 'Rated R',
  albumYear: '2000',
  releaseGroupId: 'rated-r',
  dateAdded: 1,
  ...more,
});

test('every pressing of an album gets its own place, oldest first and side by side', () => {
  const owned = toAlbums([
    pressing('reissue', { year: '2020', coverUrl: 'reissue.jpg' }),
    pressing('unknown'),
    pressing('original', { year: '2000', coverUrl: 'original.jpg' }),
    { id: 'other', artist: 'Radiohead', title: 'Kid A', dateAdded: 2 },
  ]);
  const places = arrangeShelf(toPressings(sortAlbums(owned, byName)), byArtist, byName).albums;
  assert.deepEqual(places.map(({ id }) => id), ['original', 'reissue', 'unknown', 'other']);
  assert.deepEqual(places.slice(0, 2).map(({ cover }) => cover.coverUrl), ['original.jpg', 'reissue.jpg']);
  assert.deepEqual(places.map(({ records }) => records.length), [1, 1, 1, 1]);
  assert.equal(places[1].year, '2000', 'filed by when the album came out');
});

test('pressings are described by what sets them apart', () => {
  assert.equal(pressingDetails(pressing('a', { year: '2020', country: 'DE', format: '12" Vinyl', edition: 'red vinyl' })), '2020 · DE · 12" Vinyl · red vinyl');
  assert.equal(pressingDetails(pressing('b')), '2000');
});

// ---- Colours

const pixels = (...runs: Array<[number, [number, number, number]]>) =>
  new Uint8ClampedArray(runs.flatMap(([count, rgb]) => Array.from({ length: count }, () => [...rgb, 255]).flat()));

test('a spine takes the most common colour on the sleeve, with a contrasting accent', () => {
  const colours = coverColours(pixels([60, [20, 40, 120]], [30, [250, 220, 40]], [10, [24, 44, 118]]));
  assert.match(colours.main, /^#1[45]2[89a]7[678]$/);
  assert.equal(colours.accent, '#fadc28');
});

test('a sleeve in one colour still gets a readable accent', () => {
  const { main, accent } = coverColours(pixels([100, [255, 255, 255]]));
  assert.equal(main, '#ffffff');
  assert.notEqual(isLight(accent), isLight(main));
});

// ---- Stepping back from a record

const settled = { isOut: false, isInUrl: false, hasUrlChanged: false, hasAsked: false };

test('pulling a record out adds a page for Back to leave, and stepping back takes it away', () => {
  assert.equal(followBack({ ...settled, isOut: true }), 'addPage');
  assert.equal(followBack({ ...settled, isInUrl: true }), 'leavePage');
});

test('going Back steps back from the record, and Forward pulls it out again', () => {
  assert.equal(followBack({ ...settled, isOut: true, hasUrlChanged: true }), 'stepBack');
  assert.equal(followBack({ ...settled, isInUrl: true, hasUrlChanged: true }), 'pullOut');
});

test('nothing happens once the shelf and the address agree', () => {
  for (const hasUrlChanged of [true, false]) {
    assert.equal(followBack({ ...settled, hasUrlChanged }), undefined);
    assert.equal(followBack({ ...settled, isOut: true, isInUrl: true, hasUrlChanged }), undefined);
  }
});

test('the page is only left once, or it would leave the collection too', () => {
  assert.equal(followBack({ ...settled, isInUrl: true, hasAsked: true }), undefined);
});

test('a record left alone goes back once, after the wait', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let times = 0;
    whenIdle(new EventTarget(), 20, () => times++);
    mock.timers.tick(19_999);
    assert.equal(times, 0);
    mock.timers.tick(1);
    assert.equal(times, 1);
    mock.timers.tick(60_000);
    assert.equal(times, 1);
  } finally {
    mock.timers.reset();
  }
});

test('touching, scrolling or typing starts the wait again', () => {
  for (const type of ['pointerdown', 'pointermove', 'touchmove', 'wheel', 'scroll', 'keydown']) {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const page = new EventTarget();
      let times = 0;
      whenIdle(page, 20, () => times++);
      mock.timers.tick(15_000);
      page.dispatchEvent(new Event(type));
      mock.timers.tick(19_999);
      assert.equal(times, 0, type);
      mock.timers.tick(1);
      assert.equal(times, 1, type);
    } finally {
      mock.timers.reset();
    }
  }
});

test('nothing goes back after the wait is called off', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const page = new EventTarget();
    let times = 0;
    const stop = whenIdle(page, 20, () => times++);
    stop();
    page.dispatchEvent(new Event('pointerdown'));
    mock.timers.tick(60_000);
    assert.equal(times, 0);
  } finally {
    mock.timers.reset();
  }
});
