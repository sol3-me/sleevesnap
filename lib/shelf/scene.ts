import type { Album } from '../albums';
import { ORNAMENTS, PLAYER_ART } from './artwork';
import { BOARD, buildBookcase, OPENING, POST, ROW, SLEEVE, SPINE, type Bookcase } from './bookcase';
import { isLight, shade, type CoverColours } from './colour';
import { createCoverStore } from './covers';
import { chooseDecorations } from './decorate';
import { loadThemeFont, themeFont } from './fonts';
import { advance, clamp, ease, mix, RADIANS, settle, spring, type Spring } from './motion';
import { openSleeve, VINYL_OUT as RECORD_OUT } from './openSleeve';
import {
  COVER_PIXELS,
  loadArtwork,
  ORNAMENT_TOP,
  paintPlainCover,
  paintRoom,
  paintShine,
  paintSpine,
  paintVinyl,
  PictureCache,
  PLAYER_EDGE,
  type Picture,
  type RoomPaint,
} from './paint';
import { PLAIN_VINYL, type ShelfSettings } from './settings';
import { spaceTags, tagSize } from './tags';

/** How much a sleeve grows as it comes out, on a wide screen. */
const SLEEVE_GROWTH = 0.1;
/** The sleeve of the record that's playing. */
const WALL_SLEEVE = 150;
/** How far away the viewer is, for perspective. */
const VIEWER = 1100;
const FULL_CIRCLE = Math.PI * 2;
const SPIN_SECONDS = 3.2;
const PHONE_WIDTH = 600;
const BADGE_REACH = 24;
/** The divider tags cover the front of the board they hang on. */
const TAG_HEIGHT = BOARD;
/** Space below a shelf, so its board and tags are clear of the edge. */
const TAG_ROOM = 32;
const PENCIL = new Path2D('M-7 7l1-4L3-6a2 2 0 0 1 3 3L-3 6zM1-4l3 3');
const TURNTABLE = new Path2D('M-9-7h18v14h-18zM-6 0a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M-2 0a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0M6.5-4v5l-2 2.5');

export interface ShelfSelection {
  album: Album;
  /** Its place among the records on the shelf, which leaves out the one that's playing. */
  place: number;
  count: number;
  /** The albums on the same shelf, from `start` up to, but not including, `end`. */
  shelf: { start: number; end: number };
}

/** Up close to the player, the whole bookcase, or one shelf. */
export type ShelfSpot = 'player' | 'bookcase' | 'shelf';

export interface ShelfEvents {
  onSelect(selection: ShelfSelection | null): void;
  onMove(spot: ShelfSpot): void;
  /** The sleeve that's out, or the one that's playing, was tapped. */
  onPickUp(album: Album): void;
  /** The vinyl sticking out of the sleeve was tapped. */
  onPlay(album: Album): void;
  onEdit(album: Album): void;
  /** A decoration was tapped while customising. */
  onSwap(spot: string, current: string): void;
  /** More spine colours have been found. */
  onColours(): void;
}

export interface ShelfElements {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Scrolls sideways over the canvas, so swiping feels like any other scrolling. */
  scroller: HTMLElement;
  track: HTMLElement;
}

export interface ShelfView {
  albums: Album[];
  dividers: Map<number, string>;
  /** What to show, from shownSettings. */
  settings: ShelfSettings;
  isEditing: boolean;
  /** The record someone is holding, so its sleeve isn't on the shelf or the wall. */
  heldId?: string;
  /** Its sleeve is open on the stage. If it's playing, the player stands to the left of it. */
  isInside: boolean;
  /** The album to start at, if nothing is selected yet. */
  startAt?: string;
}

export interface ShelfScene {
  update(view: ShelfView): void;
  /** Goes straight to a place, for a tab or while the strip of spines is dragged. */
  scrub(place: number): void;
  show(spot: ShelfSpot): void;
  /** Steps back from the shelves: close to the player, or the whole bookcase if there's space for it. */
  rest(): void;
  /** Pulls out one record. */
  goTo(id: string): void;
  colours(album: Album): CoverColours;
  /** How tall the stage is without a sleeve open. */
  usualHeight(): number;
  /** Where a sleeve that faces you is in the window, if it's showing. */
  sleeveOnScreen(id: string): DOMRect | undefined;
  destroy(): void;
}

interface Pose {
  x: number;
  y: number;
  size: number;
  /** 90 is edge-on, 0 faces you. */
  turn: number;
  tilt: number;
  /** Where its left edge ends up once it's fully out, and how wide the sleeve is then. */
  outX: number;
  outSize: number;
}
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** A sleeve on its way between the shelf and the player. */
interface Flight {
  album: Album;
  isLeaving: boolean;
  from: Box;
  to: Box;
  duration: number;
  startedAt?: number;
}

/**
 * Draws the shelf on one canvas and handles swiping, tapping and zooming.
 * React says what to show; this owns everything that changes every frame.
 */
export function createShelfScene({ stage, canvas, scroller, track }: ShelfElements, events: ShelfEvents): ShelfScene {
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cleanup = new AbortController();
  const listen = { signal: cleanup.signal };

  let view: ShelfView | undefined;
  let bookcase: Bookcase = buildBookcase(0, { perShelf: 50, gaps: 'none', gapSeed: 1, leaning: false }, false);
  let decorations = new Map<string, string>();
  let room: RoomPaint | undefined;
  let artwork = new Map<string, Picture>();
  const shine = paintShine();
  const spines = new PictureCache(500);
  const vinyls = new PictureCache(30);
  const plainCovers = new PictureCache(20);
  let coloursTimer: ReturnType<typeof setTimeout> | undefined;
  const covers = createCoverStore(() => {
    requestDraw();
    coloursTimer ??= setTimeout(() => {
      coloursTimer = undefined;
      events.onColours();
    }, 400);
  });

  let isPhone = false;
  let width = 0;
  /** Changes gradually when the shelf is expanded or made compact. */
  let height = 0;
  const tallness = spring();
  let fullHeight = 0;
  let density = 1;
  /** Scroll pixels per record. */
  let step = 40;
  /** The scale when zoomed in. */
  let near = 1;
  const camera = { x: 0, y: 0, scale: 1 };

  let selected = -1;
  /** The record on the player, which leaves an empty slot, and one on its way back. */
  let away = -1;
  let returning = -1;
  const flights: Flight[] = [];
  /** How far out of the shelf each moving record is, from 0 to 1. */
  const opened = new Map<number, Spring>();
  const eyeX = spring();
  const eyeY = spring();
  const zoom = spring(1);
  /** 1 is up close to the player, 0 is the whole bookcase. Only matters when zoomed out. */
  const closeness = spring();
  let isClose = true;
  /** 1 is the player on the left, with an opened sleeve beside it. */
  const beside = spring();
  const ripple = spring();
  const sway = spring();
  let isZoomedOut = true;

  let shownAt = 0;
  let glide = 0;
  let isFlicking = false;
  let isJumping = false;
  let hasTouched = false;
  let spinAngle = 0;
  let lastFrameAt = 0;
  let frame = 0;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let jumpTimer: ReturnType<typeof setTimeout> | undefined;
  let isOnScreen = true;
  let ornamentHits: Array<{ spot: string; box: Box }> = [];
  /** Buttons drawn on the record that's out. */
  let badges: Array<{ x: number; y: number; use: (album: Album) => void }> = [];

  const albums = () => view?.albums ?? [];
  const settings = () => (view as ShelfView).settings;
  /** 1 at the normal speed, bigger is slower. */
  const slowness = () => 2 ** ((5 - settings().speed) / 3);
  const slotX = (index: number) => bookcase.rows[bookcase.spines[index].row].left + POST + bookcase.spines[index].x;
  const baseOf = (index: number) => bookcase.rows[bookcase.spines[index].row].top + BOARD + OPENING;

  // ---- Swiping only counts records that are on the shelf, so the one that's playing is stepped over

  const count = () => albums().length - (away >= 0 ? 1 : 0);
  const lastPlace = () => Math.max(0, count() - 1);
  const placeOf = (index: number) => index - (away >= 0 && index > away ? 1 : 0);
  const indexAt = (place: number) => {
    const inRange = clamp(place, 0, lastPlace());
    return Math.min(away >= 0 && inRange >= away ? inRange + 1 : inRange, albums().length - 1);
  };
  const scrollFor = (index: number) => placeOf(index) * step;
  const scrolledTo = () => {
    const place = clamp(scroller.scrollLeft / step, 0, lastPlace());
    const before = Math.floor(place);
    return mix(indexAt(before), indexAt(before + 1), place - before);
  };
  const nearestRecord = (at: number) => {
    const index = Math.round(at);
    if (index !== away) return index;
    return indexAt(at >= away ? placeOf(away + 1) : away - 1);
  };

  // ---- Where things are

  const playing = () => {
    const id = view?.settings.playing;
    return id ? albums().find((album) => album.id === id) : undefined;
  };
  const player = () => PLAYER_ART[settings().player];
  const playerWidth = () => player().width + (playing() && settings().sleeve === 'top' ? WALL_SLEEVE + 26 : 0);
  /** How much room everything standing on top of the bookcase needs. */
  const topHeight = () => {
    const tall = player().height;
    if (playing() && settings().sleeve === 'wall') return tall + WALL_SLEEVE + 78;
    return Math.max(tall, playing() ? WALL_SLEEVE : 0, settings().decorations ? 150 : 0) + 34;
  };
  const playerX = () => (bookcase.oneWidth - playerWidth()) / 2;
  const playingSleeveBox = (): Box => {
    const { width: wide, height: tall } = player();
    const size = { width: WALL_SLEEVE, height: WALL_SLEEVE };
    if (settings().sleeve === 'wall') return { x: (bookcase.oneWidth - WALL_SLEEVE) / 2, y: -tall - WALL_SLEEVE - 24, ...size };
    return { x: playerX() + wide + 22, y: -WALL_SLEEVE, ...size };
  };

  /** How much of a phone's view is above and below the bottom of the shelf you're on, in shelf units. */
  function phoneView() {
    const tall = height / near;
    const below = Math.max(44, tall * 0.3 - 78);
    return { above: tall - below, below };
  }

  function pose(index: number, out: number): Pose {
    const { tilt } = bookcase.spines[index];
    const { left } = bookcase.rows[bookcase.spines[index].row];
    const [x, base] = [slotX(index), baseOf(index)];
    const straightened = tilt * (1 - Math.min(1, out * 3));
    if (isPhone) {
      // Held up above its shelf, so every spine stays in reach of a thumb.
      const { above } = phoneView();
      const size = clamp((above - SLEEVE - 46) / SLEEVE, 0.85, 1.4);
      const lift = Math.min(SLEEVE + 28, above - 8 - SLEEVE * size);
      const turned = clamp((out - 0.12) / 0.88, 0, 1);
      const outX = left + (bookcase.oneWidth - SLEEVE * size * (1 + RECORD_OUT)) / 2;
      return {
        x: mix(x, outX, turned),
        y: base - lift * out,
        size: 1 + (size - 1) * turned,
        turn: 90 * (1 - turned),
        tilt: straightened,
        outX,
        outSize: SLEEVE * size,
      };
    }
    const outSize = SLEEVE * (1 + SLEEVE_GROWTH);
    const wide = outSize * (1 + RECORD_OUT);
    const outX = clamp(x + SPINE / 2 - wide / 2, left + 8, left + bookcase.oneWidth - wide - 8);
    return {
      x: mix(x, outX, out),
      y: base - 8 * out,
      size: 1 + SLEEVE_GROWTH * out,
      turn: 90 * (1 - out),
      tilt: straightened,
      outX,
      outSize,
    };
  }

  /** How far the other records on a shelf move aside for the ones coming out. */
  function makeRoom(row: number): (index: number, x: number, isOrnament?: boolean) => number {
    const openings = isPhone ? [] : [...opened].filter(([index, { at }]) => at > 0 && bookcase.spines[index].row === row);
    if (openings.length === 0) return (_index, x) => x;
    const pushes = openings.map(([index, { at }]) => {
      const { outX, outSize } = pose(index, 1);
      const x = slotX(index);
      return { index, left: (x - outX) * at, right: (outX + outSize * (1 + RECORD_OUT) + 12 - x - SPINE) * at };
    });
    return (index, x, isOrnament = false) => {
      let moved = x;
      for (const push of pushes) {
        if (index < push.index || (isOrnament && index === push.index)) moved -= push.left;
        else if (index > push.index) moved += push.right;
      }
      return moved;
    };
  }

  // ---- Setting up

  const isBeside = () => Boolean(view?.isInside && playing()?.id === view.heldId);

  /** The height to settle at, or what it would be without a sleeve open. */
  function idealHeight(isUsual = false) {
    const tall = window.innerHeight;
    if (view?.isEditing) return Math.round(clamp(tall * (isPhone ? 0.36 : 0.46), 240, 460));
    const expanded = isPhone ? clamp(tall - 372, 340, 600) : clamp(tall * 0.62, 460, 760);
    const usual = Math.round(view?.settings.expanded ? expanded : Math.max(isPhone ? 280 : 250, expanded / 2));
    return view?.isInside && !isUsual ? openSleeve(width, tall, isBeside(), usual).height : usual;
  }

  function setHeight(to: number) {
    height = to;
    stage.style.height = `${to}px`;
    const acrossOne = isPhone ? width / (bookcase.oneWidth + 8) : width / (bookcase.oneWidth + 60);
    near = isPhone ? Math.max(0.74, acrossOne) : clamp(acrossOne, 1.1, 1.5);
    // On a wide, short stage, one whole shelf still has to fit.
    if (!isPhone) near = Math.min(near, to / (ROW + TAG_ROOM));
  }

  /** The canvas is as tall as it will need to be, so it isn't replaced on every step of a change. */
  function sizeCanvas() {
    fullHeight = Math.ceil(Math.max(height, idealHeight()));
    canvas.style.height = `${fullHeight}px`;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(fullHeight * density);
  }

  function build() {
    bookcase = buildBookcase(albums().length, settings(), isPhone);
    returning = -1;
    flights.length = 0;
    decorate();
  }

  function decorate() {
    const bookcases = Math.ceil(bookcase.rows.length / bookcase.tall);
    const spots = [
      ...Array.from({ length: bookcases * 2 }, (_, place) => `top:${place}`),
      ...bookcase.rows.flatMap(({ ornaments }) => ornaments.map(({ key }) => key)),
    ];
    const genres = albums().map(({ records }) => records.find((record) => record.genres)?.genres);
    decorations = chooseDecorations(spots, genres, settings());
  }

  function layout(keep: number, isFresh: boolean) {
    width = stage.clientWidth;
    if (!width || albums().length === 0) return;
    density = Math.min(window.devicePixelRatio || 1, 2);
    step = isPhone ? 30 : 40;
    const album = playing();
    away = album && settings().sleeve !== 'off' ? albums().indexOf(album) : -1;
    if (isFresh || height === 0) settle(tallness, idealHeight());
    setHeight(tallness.at);
    sizeCanvas();

    track.style.width = `${width + lastPlace() * step}px`;
    track.replaceChildren(
      ...Array.from({ length: count() }, (_, place) => {
        const stop = document.createElement('i');
        stop.style.cssText = `position:absolute;top:0;width:2px;height:1px;scroll-snap-align:center;pointer-events:none;left:${width / 2 + place * step - 1}px`;
        return stop;
      }),
    );
    const index = nearestRecord(clamp(keep, 0, albums().length - 1));
    scroller.scrollLeft = scrollFor(index);
    shownAt = scrolledTo();
    glide = 0;
    isFlicking = false;
    if (isFresh) {
      opened.clear();
      aimCamera(index, 0);
    }
    selected = -1;
    cancelAnimationFrame(frame);
    draw(performance.now());
  }

  /** Frames the whole shelf wherever it fits, so flipping along it doesn't move the camera at all. */
  function aimCamera(index: number, seconds: number): boolean {
    const { left } = bookcase.rows[bookcase.spines[index].row];
    const base = baseOf(index);
    const visible = width / near;
    const whole = bookcase.oneWidth + (isPhone ? 8 : 48);
    const middle = left + bookcase.oneWidth / 2;
    const slack = Math.max(0, (whole - visible) / 2);
    const x = clamp(slotX(index), middle - slack, middle + slack);
    // With only just enough height for one shelf, sit a little lower to fit its tags.
    const lower = height / near < ROW + TAG_ROOM * 2 ? 12 : -14;
    const y = isPhone ? base + phoneView().below - height / near / 2 : base - OPENING / 2 + lower;
    if (seconds === 0) {
      settle(eyeX, x);
      settle(eyeY, y);
      return false;
    }
    const stiffness = 6 / slowness();
    const isMovingX = advance(eyeX, x, stiffness, seconds, 0.05);
    const isMovingY = advance(eyeY, y, stiffness, seconds, 0.05);
    return isMovingX || isMovingY;
  }

  /** Moves the camera towards having the player in the space left of an opened sleeve. */
  function aimBeside(amount: number) {
    const { width: wide, height: tall } = player();
    const { playerRoom } = openSleeve(width, window.innerHeight, true);
    const scale = Math.min((playerRoom - 16) / wide, (height * 0.7) / tall, 2);
    const from = { ...camera };
    camera.scale = Math.exp(mix(Math.log(from.scale), Math.log(scale), amount));
    const range = 1 / scale - 1 / from.scale;
    const pan = Math.abs(range) < 1e-3 ? amount : clamp((1 / camera.scale - 1 / from.scale) / range, 0, 1);
    camera.x = mix(from.x, playerX() + wide / 2 + (width - playerRoom) / 2 / scale, pan);
    camera.y = mix(from.y, -tall / 2, pan);
  }

  // ---- Each frame

  function moveOn(now: number): { isBusy: boolean; front: number; isPresenting: boolean } {
    const gone = now - lastFrameAt;
    lastFrameAt = now;
    const seconds = (gone > 120 || gone <= 0 ? 16 : Math.min(gone, 40)) / 1000;
    const slow = slowness();
    const isStill = reducedMotion.matches;

    const target = scrolledTo();
    const before = shownAt;
    if (isStill || isJumping || Math.abs(target - shownAt) < 0.002) shownAt = target;
    else shownAt += (target - shownAt) * (1 - Math.exp(-seconds / (0.07 * slow)));
    glide = isJumping ? 0 : glide + ((shownAt - before) / seconds - glide) * (1 - Math.exp(-seconds / 0.06));
    if (Math.abs(glide) < 0.05) glide = 0;

    // Records only come out once you've settled on one. Flicking past just ripples the spines.
    const lag = Math.abs(target - shownAt);
    isFlicking = Math.abs(glide) > (isFlicking ? 2.2 : 5.5) || lag > (isFlicking ? 0.4 : 1.3);
    const front = nearestRecord(shownAt);
    const isPresenting =
      !isZoomedOut && zoom.at < 0.22 && !isFlicking && front !== away && front !== returning && count() > 0;

    let isBusy = shownAt !== target || glide !== 0;
    const note = (isMoving: boolean) => {
      isBusy = isMoving || isBusy;
    };
    const goal = idealHeight();
    if (tallness.at !== goal) {
      if (isStill) settle(tallness, goal);
      else note(advance(tallness, goal, 11 / slow, seconds, 0.4));
      setHeight(tallness.at);
    }
    if (isPresenting && !opened.has(front)) opened.set(front, spring());
    for (const [index, amount] of opened) {
      const to = isPresenting && index === front ? 1 : 0;
      if (isStill) settle(amount, to);
      else note(advance(amount, to, (to ? 8 : 10) / slow, seconds, 0.001));
      if (to === 0 && amount.at === 0) opened.delete(index);
    }
    if (isStill) {
      settle(zoom, isZoomedOut ? 1 : 0);
      aimCamera(front, 0);
    } else {
      note(advance(zoom, isZoomedOut ? 1 : 0, 5 / slow, seconds, 0.0004));
      note(advance(ripple, isFlicking && !isZoomedOut ? 1 : 0, 12, seconds, 0.003));
      note(advance(sway, isFlicking ? clamp(glide / 22, -1, 1) : 0, 8, seconds, 0.003));
      note(aimCamera(front, zoom.at > 0.97 ? 0 : seconds));
    }

    const closeTo = isClose && !view?.isEditing ? 1 : 0;
    if (isStill || zoom.at < 0.02) settle(closeness, closeTo);
    else note(advance(closeness, closeTo, 5 / slow, seconds, 0.0004));

    const far = clamp(zoom.at, 0, 1);
    const whole = Math.min(
      width / (bookcase.width + (isPhone ? 30 : 60)),
      height / (bookcase.height + topHeight() + 46),
      near * 1.02,
    );
    // Up close there's the player, whatever stands beside it, and the tops of the first records.
    const peek = 104;
    const close = Math.min(height / (topHeight() + peek), width / (playerWidth() + (isPhone ? 60 : 420)), 1.6);
    const fits = Math.exp(mix(Math.log(whole), Math.log(close), closeness.at));
    const restX = mix(bookcase.width / 2, bookcase.oneWidth / 2, closeness.at);
    const restY = mix((bookcase.height + 32 - topHeight()) / 2, peek - height / close / 2, closeness.at);
    camera.scale = Math.exp(mix(Math.log(near), Math.log(fits), far));
    // Moving and zooming together keeps the shelf you're on in place on screen.
    const range = 1 / fits - 1 / near;
    const pan = Math.abs(range) < 1e-3 ? far : clamp((1 / camera.scale - 1 / near) / range, 0, 1);
    camera.x = mix(eyeX.at, restX, pan);
    camera.y = mix(eyeY.at, restY, pan);

    if (isStill) settle(beside, isBeside() ? 1 : 0);
    else note(advance(beside, isBeside() ? 1 : 0, 7 / slow, seconds, 0.0004));
    if (beside.at > 0) aimBeside(clamp(beside.at, 0, 1));

    if (settings().spinning) spinAngle = (spinAngle + (seconds * FULL_CIRCLE) / (SPIN_SECONDS * slow)) % FULL_CIRCLE;
    return { isBusy, front, isPresenting };
  }

  function draw(now: number) {
    frame = 0;
    if (!width || !view || !room || albums().length === 0) return;
    // The browser moves the scroll itself when the width changes. Wait for the new layout, or that would lose our place.
    if (stage.clientWidth !== width) return;
    const { isBusy, front, isPresenting } = moveOn(now);

    const { scale } = camera;
    const seen = { x: camera.x - width / 2 / scale, y: camera.y - height / 2 / scale, width: width / scale, height: height / scale };
    g.setTransform(density * scale, 0, 0, density * scale, -seen.x * scale * density, -seen.y * scale * density);
    ornamentHits = [];

    drawRoom(room, seen);
    const makeRoomOn = bookcase.rows.map((_, row) => makeRoom(row));
    bookcase.rows.forEach((_, row) => drawShelf(row, makeRoomOn[row], seen));
    drawWood(room);
    drawDividers(makeRoomOn, seen);

    badges = [];
    const isPlayerSeen = seen.y < 0 && seen.x < bookcase.oneWidth;
    if (isPlayerSeen) drawPlayer();
    // The one in front is drawn last, over any still going back.
    const isHeld = (index: number) => view?.heldId !== undefined && albums()[index]?.id === view.heldId;
    for (const [index, { at }] of opened) if (index !== front && !isHeld(index)) drawOpenRecord(index, at);
    const inFront = opened.get(front);
    if (inFront && !isHeld(front)) drawOpenRecord(front, inFront.at);
    const isFlying = drawFlights(now);

    if (isPresenting) for (const offset of [0, 1, -1]) covers.picture(albums()[indexAt(placeOf(front) + offset)]);
    select(front);
    clearTimeout(idleTimer);
    if (isBusy || isFlying) requestDraw();
    // At rest, a spinning record only needs half the frames.
    else if (settings().spinning && !reducedMotion.matches && isOnScreen && (opened.size > 0 || (isPlayerSeen && playing()))) {
      idleTimer = setTimeout(requestDraw, 24);
    }
  }

  function requestDraw() {
    clearTimeout(idleTimer);
    if (!cleanup.signal.aborted) frame ||= requestAnimationFrame(draw);
  }

  function drawRoom({ wall }: RoomPaint, seen: Box) {
    const { wall: colour, decorations: hasDecorations } = settings();
    const floor = bookcase.height;
    g.fillStyle = colour;
    g.fillRect(seen.x, seen.y, seen.width, seen.height);
    g.fillStyle = wall;
    g.fillRect(seen.x, seen.y, seen.width, seen.height);
    if (seen.y + seen.height > floor) {
      g.fillStyle = shade(colour, 0.62);
      g.fillRect(seen.x, floor, seen.width, seen.y + seen.height - floor);
      g.fillStyle = '#ffffffb0';
      g.fillRect(seen.x, floor - 22, seen.width, 22);
      g.fillStyle = '#0003';
      g.fillRect(seen.x, floor, seen.width, 5);
    }
    eachBookcase((left, top, _shelves, place) => {
      g.fillStyle = '#00000038';
      g.fillRect(left + 12, top + 10, bookcase.oneWidth + 6, floor - top - 10);
      g.fillStyle = shade(colour, isLight(colour) ? 0.9 : 1.25);
      g.fillRect(left + POST, top, bookcase.inner, floor - top);
      if (!hasDecorations) return;
      const space = place > 0 ? bookcase.oneWidth * 0.3 : (bookcase.oneWidth - playerWidth()) / 2 - 22;
      if (space <= 40) return;
      drawOrnament(`top:${place * 2}`, left + 8 + space / 2, top + 2, space, 170);
      drawOrnament(`top:${place * 2 + 1}`, left + bookcase.oneWidth - 8 - space / 2, top + 2, space, 170);
    });
  }

  function eachBookcase(use: (left: number, top: number, shelves: number, place: number) => void) {
    for (let first = 0; first < bookcase.rows.length; first += bookcase.tall) {
      const { left, top } = bookcase.rows[first];
      use(left, top, Math.min(bookcase.tall, bookcase.rows.length - first), first / bookcase.tall);
    }
  }

  function drawOrnament(spot: string, x: number, base: number, space: number, tallest: number) {
    const name = decorations.get(spot);
    if (!name) return;
    const [fullWidth, fullHeight] = ORNAMENTS[name];
    const size = Math.min(1, space / fullWidth, tallest / fullHeight);
    const [wide, tall] = [fullWidth * size, fullHeight * size];
    ornamentHits.push({ spot, box: { x: x - wide / 2 - 8, y: base - tall - 8, width: wide + 16, height: tall + 8 } });
    if (view?.isEditing) {
      g.setLineDash([8, 6]);
      g.strokeStyle = isLight(settings().wall) ? '#000a' : '#fffc';
      g.lineWidth = 1.6 / Math.sqrt(camera.scale);
      g.strokeRect(x - wide / 2 - 7, base - tall - 9, wide + 14, tall + 9);
      g.setLineDash([]);
    }
    const picture = artwork.get(name);
    const above = ORNAMENT_TOP * size;
    if (picture) g.drawImage(picture, x - wide / 2, base - tall - above, wide, tall + above);
  }

  const liftOf = (index: number) => ripple.at * 15 * Math.exp(-(((index - shownAt) / 1.3) ** 2));
  const slantOf = (index: number) => sway.at * 5 * Math.exp(-(((index - shownAt) / 6) ** 2));

  function spineOf(album: Album, isDetailed: boolean): Picture {
    const { main } = covers.colours(album);
    return spines.get([album.id, main, isDetailed, isPhone].join('/'), () =>
      paintSpine(`${album.title}  ·  ${album.artist}`, main, isDetailed ? 3 : 0.75, isPhone ? 12.5 : 11),
    );
  }

  function drawShelf(row: number, moved: ReturnType<typeof makeRoom>, seen: Box) {
    const { start, end, top, left, ornaments } = bookcase.rows[row];
    const inside = left + POST;
    const base = top + BOARD + OPENING;
    const isHidden =
      base + BOARD + 40 < seen.y || top > seen.y + seen.height || inside + bookcase.inner < seen.x || inside > seen.x + seen.width;
    if (isHidden) return;
    const isDetailed = camera.scale * density > 0.55;

    g.save();
    g.beginPath();
    g.rect(inside, top, bookcase.inner, OPENING + BOARD);
    g.clip();
    const shadow = g.createLinearGradient(0, top + BOARD, 0, top + BOARD + 60);
    shadow.addColorStop(0, '#0003');
    shadow.addColorStop(1, '#0000');
    g.fillStyle = shadow;
    g.fillRect(inside, top + BOARD, bookcase.inner, 60);
    if (settings().decorations) {
      for (const { key, before, at, room: space } of ornaments) drawOrnament(key, inside + moved(before, at, true), base, space, 178);
    }
    for (let index = start; index < end; index++) {
      if (index === away || index === returning || opened.has(index)) continue;
      const x = moved(index, bookcase.spines[index].x);
      if (x < -80 || x > bookcase.inner + 80) continue;
      const angle = slantOf(index) - bookcase.spines[index].tilt;
      const y = base - liftOf(index);
      const picture = spineOf(albums()[index], isDetailed);
      if (Math.abs(angle) < 0.02) {
        g.drawImage(picture, inside + x, y - SLEEVE, SPINE, SLEEVE);
      } else {
        g.save();
        g.translate(inside + x, y);
        g.rotate(angle * RADIANS);
        g.drawImage(picture, 0, -SLEEVE, SPINE, SLEEVE);
        g.restore();
      }
    }
    g.restore();
  }

  function drawWood({ board, post }: RoomPaint) {
    // Patterns start from the origin, so each piece is drawn from its own corner.
    const piece = (x: number, y: number, wide: number, tall: number, fill: CanvasPattern) => {
      g.save();
      g.translate(x, y);
      g.fillStyle = fill;
      g.fillRect(0, 0, wide, tall);
      g.restore();
    };
    eachBookcase((left, top, shelves) => {
      for (let shelf = 0; shelf <= shelves; shelf++) {
        piece(left, top + shelf * ROW, bookcase.oneWidth, BOARD, board);
        g.fillStyle = '#0003';
        g.fillRect(left + POST, top + shelf * ROW + BOARD, bookcase.inner, 4);
      }
      piece(left, top, POST, bookcase.height - top, post);
      piece(left + bookcase.oneWidth - POST, top, POST, bookcase.height - top, post);
    });
  }

  /** Tags on the front of the shelf, all one size however few records are behind them. */
  function drawDividers(makeRoomOn: Array<ReturnType<typeof makeRoom>>, seen: Box) {
    const { dividerColour, theme } = settings();
    const dividers = [...(view?.dividers ?? [])];
    if (dividers.length === 0) return;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.font = `700 100px ${themeFont(theme)}`;
    const { wide, font } = tagSize(Math.max(...dividers.map(([, text]) => g.measureText(text).width / 100)));
    g.font = `700 ${font}px ${themeFont(theme)}`;
    bookcase.rows.forEach(({ start, end, left, top }, row) => {
      const y = top + BOARD + OPENING;
      if (y + TAG_HEIGHT < seen.y || y > seen.y + seen.height) return;
      // An open sleeve can push records off the end of the shelf, and their tags go with them.
      const onRow = dividers
        .filter(([index]) => index >= start && index < end)
        .map(([index, text]) => ({ text, at: left + POST + makeRoomOn[row](index, bookcase.spines[index].x) }))
        .filter(({ at }) => at > left + POST - SPINE && at < left + bookcase.oneWidth - POST);
      const places = spaceTags(onRow.map(({ at }) => at), wide, left + 8, left + bookcase.oneWidth - 8);
      onRow.forEach(({ text }, place) => {
        const x = places[place];
        g.fillStyle = '#0005';
        g.fillRect(x + 1, y + 2, wide, TAG_HEIGHT);
        g.fillStyle = dividerColour;
        g.fillRect(x, y, wide, TAG_HEIGHT);
        g.fillStyle = '#fff3';
        g.fillRect(x, y, wide, 1);
        g.fillStyle = isLight(dividerColour) ? '#1c1410' : '#ffffff';
        g.fillText(text, x + wide / 2, y + TAG_HEIGHT / 2 + 0.5);
      });
    });
    g.textAlign = 'left';
  }

  const coverOf = (album: Album): Picture => {
    const picture = covers.picture(album);
    if (picture) return picture;
    const colours = covers.colours(album);
    return plainCovers.get(`${album.id}/${colours.main}`, () => paintPlainCover(album.title, album.artist, colours));
  };

  function drawVinyl(album: Album, x: number, y: number, radius: number, narrowed: number, tipped: number) {
    const look = album.cover.vinyl ?? PLAIN_VINYL;
    const label = covers.colours(album);
    const key = [look.kind, look.main, look.second, label.main, label.accent].join('/');
    const picture = vinyls.get(key, () => paintVinyl(look, label));
    g.save();
    g.translate(x, y);
    g.scale(narrowed, tipped);
    g.save();
    g.rotate(spinAngle);
    g.drawImage(picture, -radius, -radius, radius * 2, radius * 2);
    g.restore();
    g.drawImage(shine, -radius, -radius, radius * 2, radius * 2);
    g.restore();
  }

  /** A record coming out: its spine, cover and vinyl, turned in space and drawn a strip at a time. */
  function drawOpenRecord(index: number, out: number) {
    const album = albums()[index];
    const { x, y, size, turn, tilt } = pose(index, out);
    const wide = SLEEVE * size;
    const sin = Math.sin(turn * RADIANS);
    const cos = Math.cos(turn * RADIANS);
    const spineWidth = SPINE * size * sin;
    const slideOut = ease(clamp((out - 0.45) / 0.55, 0, 1));

    g.save();
    g.translate(x, y - liftOf(index) * (1 - out));
    g.rotate((slantOf(index) * (1 - out) - tilt) * RADIANS);
    if (slideOut > 0) {
      drawVinyl(album, spineWidth + (wide / 2 + slideOut * wide * RECORD_OUT) * cos, -wide / 2, wide * 0.475, cos, 1);
    }
    if (out > 0.3) {
      g.fillStyle = `rgba(0,0,0,${0.22 * out})`;
      g.fillRect(spineWidth + 5, -wide + 7, wide * cos, wide - 3);
    }

    // The far edge of the cover is smaller. The middle of the view slides across as it turns.
    const middle = (wide / 2) * out;
    const edgeAt = (along: number) => {
      const shrink = VIEWER / (VIEWER + along * sin);
      return { x: spineWidth + middle + (along * cos - middle) * shrink, top: -wide / 2 - (wide / 2) * shrink, tall: wide * shrink };
    };
    const strips = sin < 0.01 ? 1 : clamp(Math.ceil((wide * cos * camera.scale) / 5), 2, 48);
    const picture = coverOf(album);
    for (let strip = 0; strip < strips; strip++) {
      const from = edgeAt((wide * strip) / strips);
      const to = edgeAt((wide * (strip + 1)) / strips);
      if (to.x <= from.x) continue;
      const { top, tall } = edgeAt((wide * (strip + 0.5)) / strips);
      const overlap = strip < strips - 1 ? 0.6 : 0;
      const source = COVER_PIXELS / strips;
      g.drawImage(picture, source * strip, 0, source, COVER_PIXELS, from.x, top, to.x - from.x + overlap, tall);
    }
    const [hinge, edge] = [edgeAt(0), edgeAt(wide)];
    if (edge.x > hinge.x) {
      g.fillStyle = `rgba(0,0,0,${0.35 * (1 - out)})`;
      g.beginPath();
      g.moveTo(hinge.x, hinge.top);
      g.lineTo(edge.x, edge.top);
      g.lineTo(edge.x, edge.top + edge.tall);
      g.lineTo(hinge.x, hinge.top + hinge.tall);
      g.fill();
      g.fillStyle = 'rgba(0,0,0,.28)';
      g.fillRect(hinge.x, -wide, Math.min(3, edge.x - hinge.x), wide);
    }
    if (spineWidth > 0.2) g.drawImage(spineOf(album, true), 0, -wide, spineWidth, wide);
    g.restore();
    if (out > 0.85 && !view?.isEditing) drawBadges(index, (out - 0.85) / 0.15);
  }

  /** A pencil on the sleeve, and a turntable on the vinyl beside it. */
  function drawBadges(index: number, strength: number) {
    const { outX, outSize, y } = pose(index, 1);
    const radius = 17 / camera.scale;
    const badge = (x: number, middle: number, use: (album: Album) => void, paint: () => void) => {
      badges.push({ x, y: middle, use });
      g.save();
      g.globalAlpha = strength;
      g.translate(x, middle);
      g.scale(radius / 17, radius / 17);
      g.fillStyle = '#0b0b0dcc';
      g.beginPath();
      g.arc(0, 0, 17, 0, FULL_CIRCLE);
      g.fill();
      g.strokeStyle = '#ffffff55';
      g.lineWidth = 1;
      g.stroke();
      paint();
      g.restore();
    };
    badge(outX + outSize - radius * 1.5, y - outSize + radius * 1.5, events.onEdit, () => {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.8;
      g.lineJoin = 'round';
      g.stroke(PENCIL);
    });
    badge(outX + outSize * (1 + RECORD_OUT / 2 - 0.02), y - outSize / 2, events.onPlay, () => {
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.6;
      g.lineJoin = 'round';
      g.stroke(TURNTABLE);
    });
  }

  function drawSleeve(album: Album, { x, y, width: wide, height: tall }: Box, border: number) {
    const edge = 5 * border;
    g.fillStyle = 'rgba(0,0,0,.25)';
    g.fillRect(x + 3 - edge, y + 6 - edge, wide + edge * 2, tall + edge * 2);
    if (border > 0) {
      g.fillStyle = '#fff';
      g.fillRect(x - edge, y - edge, wide + edge * 2, tall + edge * 2);
    }
    g.drawImage(coverOf(album), x, y, wide, tall);
  }

  function drawPlayer() {
    const { player: kind, sleeve, wall, theme } = settings();
    const art = player();
    const album = playing();
    const isArriving = flights.some((flight) => flight.album === album && flight.isLeaving);
    const x = playerX();
    const drawPart = (part: 'back' | 'front') => {
      const picture = artwork.get(`${kind}/${part}`);
      const edge = PLAYER_EDGE;
      if (picture) g.drawImage(picture, x - edge, -art.height - edge, art.width + edge * 2, art.height + edge * 2);
    };
    const [centreX, centreY, radius, tipped] = art.platter;
    drawPart('back');
    if (album && !isArriving) drawVinyl(album, x + centreX, -art.height + centreY, radius, 1, tipped);
    drawPart('front');
    if (!album || sleeve === 'off') return;
    if (!isArriving && view?.heldId !== album.id) drawSleeve(album, playingSleeveBox(), sleeve === 'wall' ? 1 : 0);
    if (sleeve === 'wall') {
      g.font = `19px ${themeFont(theme)}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = isLight(wall) ? '#1c1a18' : '#ffffff';
      g.fillText('Now playing', bookcase.oneWidth / 2, -art.height - WALL_SLEEVE - 46);
      g.textAlign = 'left';
    }
  }

  function drawFlights(now: number): boolean {
    for (const flight of [...flights]) {
      flight.startedAt ??= now;
      const { album, from, to, isLeaving, duration } = flight;
      const done = clamp((now - flight.startedAt) / duration, 0, 1);
      const along = done ** 3 * (done * (6 * done - 15) + 10);
      const box = {
        x: mix(from.x, to.x, along),
        y: mix(from.y, to.y, along) - Math.sin(along * Math.PI) * 40,
        width: mix(from.width, to.width, along),
        height: mix(from.height, to.height, along),
      };
      drawSleeve(album, box, settings().sleeve === 'wall' ? (isLeaving ? along : 1 - along) : 0);
      if (done === 1) {
        flights.splice(flights.indexOf(flight), 1);
        if (!isLeaving) returning = -1;
        requestDraw();
      }
    }
    return flights.length > 0;
  }

  function select(index: number) {
    if (index === selected) return;
    if (selected >= 0 && hasTouched && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(4);
    selected = index;
    const { start, end } = bookcase.rows[bookcase.spines[index].row];
    events.onSelect({ album: albums()[index], place: placeOf(index), count: count(), shelf: { start, end } });
  }

  // ---- Playing a record carries it from the shelf to the player, and the last one goes back

  function changeRecord(previous: Album | undefined, previousBox: Box | undefined) {
    const from = selected;
    const next = playing();
    const nextIndex = next ? albums().indexOf(next) : -1;
    const held = opened.get(nextIndex);
    let start: Box | undefined;
    if (next && held) {
      const { x, y, size } = pose(nextIndex, held.at);
      start = { x, y: y - SLEEVE * size, width: SLEEVE * size, height: SLEEVE * size };
      opened.delete(nextIndex);
    }
    flights.length = 0;
    returning = -1;
    layout(from, false);
    if (!reducedMotion.matches && settings().sleeve !== 'off') {
      const duration = 1200 * slowness();
      if (previous && previousBox) {
        returning = albums().indexOf(previous);
        const slot = { x: slotX(returning), y: baseOf(returning) - SLEEVE, width: SPINE, height: SLEEVE };
        flights.push({ album: previous, isLeaving: false, from: previousBox, to: slot, duration });
      }
      if (next && start) flights.push({ album: next, isLeaving: true, from: start, to: playingSleeveBox(), duration });
    }
    hasTouched = false;
    rest();
  }

  // ---- Getting around

  let glideFrame = 0;
  let glideTarget = -1;
  function stopGliding() {
    cancelAnimationFrame(glideFrame);
    glideFrame = 0;
    glideTarget = -1;
    scroller.style.scrollSnapType = 'x mandatory';
  }
  function glideTo(index: number) {
    stopGliding();
    const from = scroller.scrollLeft;
    const to = scrollFor(index);
    if (reducedMotion.matches) {
      scroller.scrollLeft = to;
      return;
    }
    glideTarget = index;
    scroller.style.scrollSnapType = 'none';
    const duration = clamp(300 + Math.abs(to - from) * 0.7, 320, 1200) * slowness();
    const startedAt = performance.now();
    const tick = () => {
      const done = clamp((performance.now() - startedAt) / duration, 0, 1);
      scroller.scrollLeft = mix(from, to, ease(done));
      if (done < 1) glideFrame = requestAnimationFrame(tick);
      else stopGliding();
    };
    tick();
  }
  function moveBy(by: number) {
    glideTo(indexAt(placeOf(glideTarget >= 0 ? glideTarget : Math.max(selected, 0)) + by));
  }
  /** The camera travels, but the records in between don't flash past. */
  function jumpTo(index: number) {
    stopGliding();
    isJumping = true;
    scroller.scrollLeft = scrollFor(index);
    requestDraw();
    clearTimeout(jumpTimer);
    jumpTimer = setTimeout(() => {
      isJumping = false;
      requestDraw();
    }, 120);
  }
  function setZoomedOut(isOut: boolean) {
    if (isZoomedOut === isOut) return;
    isZoomedOut = isOut;
    events.onMove(isOut ? (isClose ? 'player' : 'bookcase') : 'shelf');
    requestDraw();
  }
  function show(spot: ShelfSpot) {
    if (spot !== 'shelf') isClose = spot === 'player';
    isZoomedOut = spot !== 'shelf';
    events.onMove(spot);
    requestDraw();
  }
  const rest = () => show(settings().expanded ? 'bookcase' : 'player');
  function goToIndex(index: number) {
    hasTouched = false;
    if (index === away) {
      show('player');
      return;
    }
    if (zoom.at > 0.5 || bookcase.spines[index].row !== bookcase.spines[selected]?.row) jumpTo(index);
    else glideTo(index);
    setZoomedOut(false);
  }

  const takeOver = () => {
    hasTouched = true;
    stopGliding();
  };
  scroller.addEventListener(
    'scroll',
    () => {
      // Flipping through records zooms in by itself.
      if (!isJumping && isZoomedOut && hasTouched) setZoomedOut(false);
      requestDraw();
    },
    { passive: true, ...listen },
  );
  scroller.addEventListener('touchstart', takeOver, { passive: true, ...listen });
  scroller.addEventListener('wheel', takeOver, { passive: true, ...listen });
  scroller.addEventListener(
    'keydown',
    (event) => {
      const facing = isZoomedOut ? playing() : albums()[selected];
      if (event.key === 'Enter' && facing) events.onPickUp(facing);
      const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!by) return;
      event.preventDefault();
      hasTouched = true;
      setZoomedOut(false);
      moveBy(by);
    },
    listen,
  );

  // Touch scrolls by itself; a mouse needs dragging.
  let drag: { startX: number; startScroll: number; lastX: number; lastAt: number; speed: number } | undefined;
  let hasDragged = false;
  scroller.addEventListener(
    'pointerdown',
    (event) => {
      hasDragged = false;
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      stopGliding();
      const { clientX, timeStamp } = event;
      drag = { startX: clientX, startScroll: scroller.scrollLeft, lastX: clientX, lastAt: timeStamp, speed: 0 };
    },
    listen,
  );
  window.addEventListener(
    'pointermove',
    ({ clientX, timeStamp }) => {
      if (!drag || (!hasDragged && Math.abs(clientX - drag.startX) < 5)) return;
      hasDragged = hasTouched = true;
      scroller.style.scrollSnapType = 'none';
      scroller.style.cursor = 'grabbing';
      scroller.scrollLeft = drag.startScroll - (clientX - drag.startX);
      drag.speed = drag.speed * 0.6 + ((drag.lastX - clientX) / Math.max(timeStamp - drag.lastAt, 1)) * 0.4;
      drag.lastX = clientX;
      drag.lastAt = timeStamp;
    },
    listen,
  );
  const endDrag = () => {
    if (!drag) return;
    const { speed } = drag;
    drag = undefined;
    if (!hasDragged) return;
    scroller.style.cursor = '';
    glideTo(indexAt(Math.round(scroller.scrollLeft / step + clamp((speed * 200) / step, -9, 9))));
  };
  window.addEventListener('pointerup', endDrag, listen);
  window.addEventListener('pointercancel', endDrag, listen);

  scroller.addEventListener(
    'click',
    (event) => {
      if (hasDragged) {
        hasDragged = false;
        return;
      }
      const box = stage.getBoundingClientRect();
      const x = camera.x + (event.clientX - box.left - width / 2) / camera.scale;
      const y = camera.y + (event.clientY - box.top - height / 2) / camera.scale;
      tap(x, y);
    },
    listen,
  );

  function tap(x: number, y: number) {
    const isIn = (box: Box) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
    const ornament = view?.isEditing ? ornamentHits.find(({ box }) => isIn(box)) : undefined;
    if (ornament) {
      events.onSwap(ornament.spot, decorations.get(ornament.spot) ?? '');
      return;
    }
    const badge = badges.find((spot) => Math.hypot(spot.x - x, spot.y - y) * camera.scale < BADGE_REACH);
    if (badge) {
      badge.use(albums()[selected]);
      return;
    }
    if ((opened.get(selected)?.at ?? 0) > 0.8) {
      const { x: left, y: base, outSize } = pose(selected, 1);
      if (isIn({ x: left, y: base - outSize, width: outSize, height: outSize })) {
        events.onPickUp(albums()[selected]);
        return;
      }
      if (isIn({ x: left + outSize, y: base - outSize, width: outSize * RECORD_OUT, height: outSize })) {
        events.onPlay(albums()[selected]);
        return;
      }
    }
    if (y < 0) {
      const album = playing();
      if (album && Math.abs(x - bookcase.oneWidth / 2) < playerWidth() / 2 + 40) events.onPickUp(album);
      return;
    }

    const row = bookcase.rows.findIndex(
      ({ left, top }) => x > left && x < left + bookcase.oneWidth && y > top && y < top + ROW,
    );
    if (row < 0) return;
    const { start, end, left } = bookcase.rows[row];
    const moved = makeRoom(row);
    let closest = -1;
    let closestDistance = 40;
    for (let index = start; index < end; index++) {
      if (index === away) continue;
      const distance = Math.abs(left + POST + moved(index, bookcase.spines[index].x) + SPINE / 2 - x);
      if (distance < closestDistance) [closest, closestDistance] = [index, distance];
    }
    if (closest < 0) return;
    goToIndex(closest);
  }

  // ---- What React asks for

  function update(next: ShelfView) {
    const previous = view;
    const was = previous?.settings;
    const { settings: now } = next;
    const selectedId = albums()[selected]?.id ?? next.startAt;
    const previousAlbum = playing();
    const previousBox = previousAlbum && was?.sleeve !== 'off' ? playingSleeveBox() : undefined;
    const differs = (...keys: Array<keyof ShelfSettings>) => !was || keys.some((key) => was[key] !== now[key]);
    const wasPhone = isPhone;

    view = next;
    isPhone = stage.clientWidth < PHONE_WIDTH;
    if (next.albums.length === 0) {
      selected = -1;
      events.onSelect(null);
      return;
    }
    if (differs('pattern', 'wood')) room = paintRoom(g, now);
    if (differs('theme')) void loadThemeFont(now.theme).then(requestDraw);

    const isSame = (before: Album[] = [], after: Album[]) =>
      before.length === after.length && before.every(({ id }, index) => id === after[index].id);
    const isRearranged = !isSame(previous?.albums, next.albums) || String([...(previous?.dividers ?? [])]) !== String([...next.dividers]);
    // Sorting or grouping differently starts again from the first shelf, unless a record is out.
    const isSortedAgain = previous?.albums.length === next.albums.length && !isSame(previous.albums, next.albums);
    const keepId = isSortedAgain && isZoomedOut ? undefined : selectedId;
    if (previous?.albums !== next.albums) covers.findColours(next.albums);
    if (!was) {
      rest();
      settle(closeness, isClose ? 1 : 0);
    }
    if (isRearranged || wasPhone !== isPhone || differs('perShelf', 'gaps', 'gapSeed', 'leaning')) {
      build();
      layout(Math.max(0, next.albums.findIndex(({ id }) => id === keepId)), true);
      return;
    }
    if (previous?.isEditing && !next.isEditing) rest();
    else if (was && differs('expanded') && isZoomedOut) rest();
    // The player has to be in view to stand beside its opened sleeve.
    if (isBeside() && !isZoomedOut) rest();
    if (differs('decorFrom', 'decorSeed', 'picks')) decorate();
    if (differs('playing') && !differs('player', 'sleeve')) changeRecord(previousAlbum, previousBox);
    else if (differs('playing', 'player', 'sleeve', 'expanded') || previous?.isEditing !== next.isEditing || previous?.isInside !== next.isInside) {
      layout(selected, false);
    } else requestDraw();
  }

  void loadArtwork().then((pictures) => {
    artwork = pictures;
    requestDraw();
  });
  void document.fonts.ready.then(() => {
    spines.clear();
    requestDraw();
  });
  const resizing = new ResizeObserver(() => {
    if (!view || stage.clientWidth === width) return;
    const crossesOver = stage.clientWidth < PHONE_WIDTH !== isPhone;
    if (crossesOver) {
      isPhone = !isPhone;
      build();
    }
    layout(Math.max(selected, 0), true);
  });
  resizing.observe(stage);
  const watching = new IntersectionObserver(([entry]) => {
    isOnScreen = entry.isIntersecting;
    if (isOnScreen) requestDraw();
  });
  watching.observe(stage);

  return {
    update,
    scrub(place) {
      takeOver();
      setZoomedOut(false);
      scroller.scrollLeft = place * step;
    },
    show(spot) {
      hasTouched = false;
      show(spot);
    },
    rest() {
      hasTouched = false;
      rest();
    },
    goTo(id) {
      const index = albums().findIndex((album) => album.id === id);
      if (index >= 0) goToIndex(index);
    },
    colours: covers.colours,
    usualHeight: () => idealHeight(true),
    sleeveOnScreen(id) {
      const index = albums().findIndex((album) => album.id === id);
      let box: Box | undefined;
      if (index >= 0 && (opened.get(index)?.at ?? 0) > 0.5) {
        const { x, y, size } = pose(index, opened.get(index)?.at ?? 1);
        box = { x, y: y - SLEEVE * size, width: SLEEVE * size, height: SLEEVE * size };
      } else if (playing()?.id === id && settings().sleeve !== 'off') {
        box = playingSleeveBox();
      }
      if (!box) return undefined;
      const { left, top } = stage.getBoundingClientRect();
      const { scale } = camera;
      return new DOMRect(
        left + width / 2 + (box.x - camera.x) * scale,
        top + height / 2 + (box.y - camera.y) * scale,
        box.width * scale,
        box.height * scale,
      );
    },
    destroy() {
      cleanup.abort();
      resizing.disconnect();
      watching.disconnect();
      covers.destroy();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(glideFrame);
      clearTimeout(idleTimer);
      clearTimeout(jumpTimer);
      clearTimeout(coloursTimer);
    },
  };
}
