import React, { useEffect, useRef, useState } from 'react';
import { albumCoverUrls, type Album } from '../../lib/albums';
import type { TabStop } from '../../lib/shelf/arrange';
import { clamp } from '../../lib/shelf/motion';
import { AlbumCover } from '../AlbumCover';
import { Icons } from '../Icons';

interface NavigationProps {
  tabs: TabStop[];
  /** Which record on the shelf is out, or undefined while nobody is browsing. */
  place?: number;
  onGo: (place: number) => void;
  /** It was pressed, or let go. */
  onHold: (isHeld: boolean) => void;
}

/** Pressing or dragging along a bar reports which of its `count` parts is under the pointer, once each. */
function useDragAlong(count: number, onPart: (part: number) => void, onHold: NavigationProps['onHold']) {
  const last = useRef(-1);
  useEffect(() => () => onHold(false), []);
  const letGo = () => onHold(false);
  const move = (event: { currentTarget: HTMLElement; clientX: number }) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const part = clamp(Math.floor(((event.clientX - left) / width) * count), 0, count - 1);
    if (part === last.current) return;
    last.current = part;
    onPart(part);
  };
  return {
    onPointerDown(event: any) {
      event.currentTarget.setPointerCapture(event.pointerId);
      last.current = -1;
      onHold(true);
      move(event);
    },
    onPointerMove(event: any) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
  };
}

/** The divider a record is behind. */
const tabAt = (tabs: TabStop[], place: number) => tabs.filter((tab) => !tab.isEmpty && tab.place <= place).at(-1);

/** The shelf's dividers as a row of tabs. */
export const DividerTabs: React.FC<NavigationProps> = ({ tabs, place, onGo, onHold }: NavigationProps) => {
  const current = place === undefined ? undefined : tabAt(tabs, place);
  const drag = useDragAlong(tabs.length, (part) => {
    if (!tabs[part].isEmpty) onGo(tabs[part].place);
  }, onHold);
  return (
    <div
      role="group"
      aria-label="Jump to a divider"
      {...drag}
      className="flex cursor-pointer touch-none select-none border-b border-white/5 bg-vinyl-900 px-1"
    >
      {tabs.map((tab) => (
        <button
          key={tab.text}
          type="button"
          aria-current={tab === current || undefined}
          disabled={tab.isEmpty}
          title={tab.isEmpty ? 'Its only record is on the player' : undefined}
          // The bar handles the pointer, so this is only for the keyboard.
          onClick={(event: { detail: number }) => event.detail === 0 && onGo(tab.place)}
          className={`flex h-12 min-w-0 flex-1 items-center justify-center rounded-b-lg font-bold transition-colors ${
            tabs.length > 20 ? 'text-xs md:text-sm' : 'text-sm'
          } ${tab === current ? 'bg-vinyl-accent text-vinyl-950' : 'text-gray-300 hover:bg-white/10 hover:text-white disabled:text-gray-600'}`}
        >
          {tab.text}
        </button>
      ))}
    </div>
  );
};

/** How far a finger goes sideways before it's sliding, rather than scrolling the page. */
const SLIDE_AFTER = 6;

/**
 * Tapping or sliding along a track with `count` places. A finger does nothing
 * until it lifts or goes sideways, so scrolling the page past the track
 * doesn't move the shelf.
 */
function useSlide(count: number, { onGo, onHold }: Pick<NavigationProps, 'onGo' | 'onHold'>) {
  const [isSliding, setIsSliding] = useState(false);
  const press = useRef<{ x: number; last: number; isSliding: boolean } | null>(null);
  // It can go while it's held.
  useEffect(() => () => onHold(false), []);
  const move = (event: { currentTarget: HTMLElement; clientX: number }) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const place = clamp(Math.floor(((event.clientX - left) / width) * count), 0, count - 1);
    if (!press.current || place === press.current.last) return;
    press.current.last = place;
    onGo(place);
  };
  const start = (event: any) => {
    if (!press.current) return;
    press.current.isSliding = true;
    setIsSliding(true);
    move(event);
  };
  const stop = () => {
    press.current = null;
    onHold(false);
    setIsSliding(false);
  };
  return {
    isSliding,
    slide: {
      onPointerDown(event: any) {
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        press.current = { x: event.clientX, last: -1, isSliding: false };
        onHold(true);
        if (event.pointerType === 'mouse') start(event);
      },
      onPointerMove(event: any) {
        if (!event.isPrimary || !press.current) return;
        if (press.current.isSliding) move(event);
        else if (Math.abs(event.clientX - press.current.x) > SLIDE_AFTER) start(event);
      },
      onPointerUp(event: any) {
        if (!event.isPrimary) return;
        if (press.current && !press.current.isSliding) move(event);
        stop();
      },
      // The browser took over to scroll the page.
      onPointerCancel: stop,
    },
  };
}

interface SpineStripProps extends NavigationProps {
  /** The records on the shelf, in order. */
  albums: Album[];
  /** A spine colour for each of them. */
  colours: string[];
}

const STRIP_HEIGHT = 36;
const LETTER_WIDTH = 7.5;
const LABEL_GAP = 4;

/** Where the labels under the strip go. Any that would run into the one before are left out. */
function stripLabels(tabs: TabStop[], count: number, width: number) {
  const labels: Array<{ text: string; left: number }> = [];
  let end = 0;
  for (const { text, place, isEmpty } of tabs) {
    const wide = text.length * LETTER_WIDTH;
    const left = Math.min((place / count) * width, width - wide);
    if (isEmpty || left < end) continue;
    labels.push({ text, left });
    end = left + wide + LABEL_GAP;
  }
  return labels;
}

/** Every spine in miniature, with a handle to slide along them and an arrow either side to go one at a time. */
export const SpineStrip: React.FC<SpineStripProps> = ({ tabs, albums, colours, place, onGo, onHold }: SpineStripProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const count = albums.length;
  const { isSliding, slide } = useSlide(count, { onGo, onHold });

  // The handle stays where it was once the record goes back.
  const lastPlace = useRef(0);
  if (place !== undefined) lastPlace.current = place;
  const at = clamp(lastPlace.current, 0, count - 1);
  const album = place === undefined ? undefined : albums[at];
  /** An arrow pulls out the record at the handle first, if none is out. */
  const step = (by: number) => onGo(album ? clamp(at + by, 0, count - 1) : at);
  const middle = `${((at + 0.5) / count) * 100}%`;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const watching = new ResizeObserver(() => setWidth(canvas.clientWidth));
    watching.observe(canvas);
    return () => watching.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const c = canvas?.getContext('2d');
    if (!canvas || !c || !width) return;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * density;
    canvas.height = STRIP_HEIGHT * density;
    c.scale(density, density);
    const wide = width / colours.length;
    const gap = wide > 3 ? 1 : 0;
    colours.forEach((colour, index) => {
      c.fillStyle = colour;
      c.fillRect(index * wide, 0, wide - gap + (gap ? 0 : 0.5), STRIP_HEIGHT);
    });
  }, [colours, width]);

  return (
    <div className="border-b border-white/5 bg-vinyl-900 px-3 pb-2 pt-3 md:px-4">
      <div className="flex items-baseline justify-between gap-3 px-1 text-sm">
        <span className="font-semibold text-white">Slide through your records</span>
        <span className="shrink-0 tabular-nums text-gray-300">{album ? `${at + 1} of ${count}` : `${count} records`}</span>
      </div>
      <div className="flex items-start gap-2 md:gap-3">
        <Arrow label="Previous record" isOff={album !== undefined && at === 0} onClick={() => step(-1)}>
          <Icons.ChevronLeft />
        </Arrow>
        {/* Half a handle of room at each end. */}
        <div className="min-w-0 flex-1 px-3.5">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Slide through your records"
            aria-valuemin={1}
            aria-valuemax={count}
            aria-valuenow={at + 1}
            aria-valuetext={album && `${album.title} by ${album.artist}, ${at + 1} of ${count}`}
            {...slide}
            onKeyDown={(event: KeyboardEvent) => {
              const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: count - 1 }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              onGo(clamp(next, 0, count - 1));
            }}
            className="relative flex h-16 cursor-grab touch-pan-y select-none items-center active:cursor-grabbing"
          >
            <canvas ref={canvasRef} className="block w-full rounded-md ring-1 ring-white/25" style={{ height: STRIP_HEIGHT }} />
            <span
              data-handle
              aria-hidden="true"
              className={`absolute flex h-13 w-7 -translate-x-1/2 items-center justify-center gap-[3px] rounded-lg bg-white shadow-lg shadow-black/70 ring-2 ring-vinyl-950 transition-transform ${
                isSliding ? 'scale-110' : ''
              }`}
              style={{ left: middle }}
            >
              {[0, 1, 2].map((line) => (
                <span key={line} className="h-5 w-0.5 rounded-full bg-vinyl-950/60" />
              ))}
            </span>
            {isSliding && album && <Preview album={album} tab={tabAt(tabs, at)?.text} middle={middle} />}
          </div>
          {tabs.length > 0 && (
            <div aria-hidden="true" className="relative h-4 text-[11px] font-semibold text-gray-200">
              {stripLabels(tabs, count, width).map(({ text, left }) => (
                <span key={text} className="absolute" style={{ left }}>
                  {text}
                </span>
              ))}
            </div>
          )}
        </div>
        <Arrow label="Next record" isOff={album !== undefined && at === count - 1} onClick={() => step(1)}>
          <Icons.ChevronRight />
        </Arrow>
      </div>
    </div>
  );
};

function Arrow({ label, isOff, onClick, children }: { label: string; isOff: boolean; onClick: () => void; children?: any }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={isOff} onClick={onClick} className="btn btn-quiet my-2.5 w-11 shrink-0 px-0">
      {children}
    </button>
  );
}

/** The record under the handle, above the finger so it isn't covered. It leans in at the ends to stay on the screen. */
function Preview({ album, tab, middle }: { album: Album; tab?: string; middle: string }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute bottom-full z-10 mb-1 flex w-56 items-center gap-2.5 rounded-xl bg-white p-1.5 pr-3 text-vinyl-950 shadow-xl shadow-black/60"
      style={{ left: middle, transform: `translateX(-${middle})` }}
    >
      <AlbumCover urls={albumCoverUrls(album)} className="h-11 w-11" />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-sm">{album.title}</b>
        <span className="block truncate text-xs">{album.artist}</span>
      </span>
      {tab && <b className="text-lg">{tab}</b>}
    </span>
  );
}
