import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { BrowseOption } from '../../hooks/useBrowseOption';
import { albumCoverUrls, type Album } from '../../lib/albums';
import type { TabStop } from '../../lib/shelf/arrange';
import { browseSections, sectionAt, type BrowseSection } from '../../lib/shelf/browsing';
import { clamp } from '../../lib/shelf/motion';
import { AlbumCover } from '../AlbumCover';

interface OptionProps {
  tabs: TabStop[];
  /** The records on the shelf, in order. */
  albums: Album[];
  /** A spine colour for each of them. */
  colours: string[];
  /** Which of them is out, or undefined while nobody is browsing. */
  place?: number;
  onGo: (place: number) => void;
}

interface ShelfBrowseOptionProps extends OptionProps {
  option: Exclude<BrowseOption, 'today'>;
}

interface ControlProps extends OptionProps {
  sections: BrowseSection[];
  /** The one that's out, or the last one that was. */
  at: number;
}

const BAR = 'border-b border-white/5 bg-vinyl-900';

/** The control being compared, in the place of the strip of spines. */
export const ShelfBrowseOption: React.FC<ShelfBrowseOptionProps> = ({ option, ...props }: ShelfBrowseOptionProps) => {
  const { tabs, albums, place } = props;
  const sections = useMemo(() => browseSections(tabs, albums.length), [tabs, albums.length]);
  const lastPlace = useRef(0);
  if (place !== undefined) lastPlace.current = place;
  const control = { ...props, sections, at: clamp(lastPlace.current, 0, albums.length - 1) };
  if (option === 'handle') return <HandleControl {...control} />;
  if (option === 'arrows') return <ArrowsControl {...control} />;
  if (option === 'covers') return <CoversControl {...control} />;
  return <LettersControl {...control} />;
};

/** How far a finger goes sideways before it's sliding, rather than scrolling the page. */
const SLIDE_AFTER = 6;

/**
 * Tapping or sliding along a track. A finger does nothing until it lifts or
 * goes sideways, so scrolling the page past the track doesn't move the shelf.
 */
function useSlide({ albums, at, place, onGo }: Pick<ControlProps, 'albums' | 'at' | 'place' | 'onGo'>) {
  const [isSliding, setIsSliding] = useState(false);
  const press = useRef<{ x: number; last: number; isSliding: boolean } | null>(null);
  const count = albums.length;
  const move = (event: { currentTarget: HTMLElement; clientX: number }) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const next = clamp(Math.floor(((event.clientX - left) / width) * count), 0, count - 1);
    if (!press.current || next === press.current.last) return;
    press.current.last = next;
    onGo(next);
  };
  const start = (event: any) => {
    if (!press.current) return;
    press.current.isSliding = true;
    setIsSliding(true);
    move(event);
  };
  const stop = () => {
    press.current = null;
    setIsSliding(false);
  };
  const album = place === undefined ? undefined : albums[place];
  return {
    isSliding,
    track: {
      role: 'slider',
      tabIndex: 0,
      'aria-label': 'Slide through your records',
      'aria-valuemin': 1,
      'aria-valuemax': count,
      'aria-valuenow': at + 1,
      'aria-valuetext': album && `${album.title} by ${album.artist}, ${at + 1} of ${count}`,
      onPointerDown(event: any) {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        press.current = { x: event.clientX, last: -1, isSliding: false };
        if (event.pointerType === 'mouse') start(event);
      },
      onPointerMove(event: any) {
        if (press.current?.isSliding) move(event);
        else if (press.current && Math.abs(event.clientX - press.current.x) > SLIDE_AFTER) start(event);
      },
      onPointerUp(event: any) {
        if (press.current && !press.current.isSliding) move(event);
        stop();
      },
      onPointerCancel: stop,
      onKeyDown(event: any) {
        const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: count - 1 }[event.key as string];
        if (next === undefined) return;
        event.preventDefault();
        onGo(clamp(next, 0, count - 1));
      },
    } as const,
  };
}

/** Where the middle of a record is along a track, in percent. */
const middleOf = (place: number, count: number) => ((place + 0.5) / count) * 100;

function Spines({ colours, className }: { colours: string[]; className: string }) {
  return (
    <div aria-hidden="true" className={`flex overflow-hidden ${className}`}>
      {colours.map((colour, index) => (
        <span
          key={index}
          className={`min-w-0 flex-1 ${colours.length > 100 ? '' : 'border-r border-black/40'}`}
          style={{ backgroundColor: colour }}
        />
      ))}
    </div>
  );
}

const LEAST_LABEL_GAP = 4.5;

/** The strip of spines, with a handle that's always there and says what it's on. */
function HandleControl(props: ControlProps) {
  const { albums, colours, sections, place, at } = props;
  const { isSliding, track } = useSlide(props);
  const album = place === undefined ? undefined : albums[place];
  const middle = middleOf(at, albums.length);
  let lastLabel = -Infinity;
  const labels = sections.filter(({ start }) => {
    const left = (start / albums.length) * 100;
    if (left - lastLabel < LEAST_LABEL_GAP) return false;
    lastLabel = left;
    return true;
  });
  return (
    <div className={`${BAR} px-4 pb-2 pt-3`}>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold text-white">Slide through your records</span>
        <span className="shrink-0 tabular-nums text-gray-400">{album ? `${at + 1} of ${albums.length}` : `${albums.length} records`}</span>
      </div>
      <div className="px-3.5">
        <div {...track} className="group relative flex h-16 cursor-grab touch-pan-y select-none items-center active:cursor-grabbing">
          <Spines colours={colours} className="h-9 w-full rounded-md ring-1 ring-white/25" />
          <span
            aria-hidden="true"
            className={`absolute flex h-13 w-7 -translate-x-1/2 items-center justify-center gap-[3px] rounded-lg bg-white shadow-lg shadow-black/70 ring-2 ring-vinyl-950 transition-transform ${
              isSliding ? 'scale-110' : 'group-hover:scale-105'
            }`}
            style={{ left: `${middle}%` }}
          >
            {[0, 1, 2].map((line) => (
              <span key={line} className="h-5 w-0.5 rounded-full bg-vinyl-950/60" />
            ))}
          </span>
          {isSliding && album && (
            // Above the finger, and never off the side.
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-full z-10 mb-1 flex w-56 items-center gap-2.5 rounded-xl bg-white p-1.5 pr-3 text-vinyl-950 shadow-xl shadow-black/60"
              style={{ left: `${middle}%`, transform: `translateX(-${middle}%)` }}
            >
              <AlbumCover urls={albumCoverUrls(album)} className="h-11 w-11" />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm">{album.title}</b>
                <span className="block truncate text-xs">{album.artist}</span>
              </span>
              <b className="text-lg">{sectionAt(sections, at)?.text}</b>
            </span>
          )}
        </div>
        <div aria-hidden="true" className="relative h-4 text-xs font-semibold text-gray-300">
          {labels.map(({ text, start }) => (
            <span key={text} className="absolute whitespace-nowrap" style={{ left: `${(start / albums.length) * 100}%` }}>
              {text}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

const Chevron = ({ isBack = false }: { isBack?: boolean }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={isBack ? 'm15 5-7 7 7 7' : 'm9 5 7 7-7 7'} />
  </svg>
);

/** Back and next, like a music player, with a thin slider between them for longer jumps. */
function ArrowsControl(props: ControlProps) {
  const { albums, colours, sections, place, at, onGo } = props;
  const { track } = useSlide(props);
  const last = albums.length - 1;
  const isOut = place !== undefined;
  const step = (by: number) => onGo(isOut ? clamp(at + by, 0, last) : at);
  const button = 'btn btn-quiet h-12 w-12 shrink-0 px-0';
  const middle = middleOf(at, albums.length);
  return (
    <div className={`${BAR} flex items-center gap-4 px-4 py-3`}>
      <button type="button" aria-label="Previous record" className={button} disabled={isOut && at === 0} onClick={() => step(-1)}>
        <Chevron isBack />
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-center text-sm tabular-nums text-gray-300">
          <b className="font-semibold text-white">{sectionAt(sections, at)?.text}</b> · {at + 1} of {albums.length}
        </p>
        <div {...track} className="relative flex h-11 cursor-pointer touch-pan-y select-none items-center">
          <Spines colours={colours} className="h-2.5 w-full rounded-full ring-1 ring-white/30" />
          <span
            aria-hidden="true"
            className="absolute h-6 w-6 -translate-x-1/2 rounded-full bg-white shadow-md shadow-black/70 ring-2 ring-vinyl-950"
            style={{ left: `${middle}%` }}
          />
        </div>
      </div>
      <button type="button" aria-label="Next record" className={button} disabled={isOut && at === last} onClick={() => step(1)}>
        <Chevron />
      </button>
    </div>
  );
}

/** Brings one child of a row that scrolls sideways into view, leaving the page where it is. */
function useKeepInView(index: number) {
  const row = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);
  useEffect(() => {
    const child = row.current?.children[index] as HTMLElement | undefined;
    if (!row.current || !child) return;
    const isCalm = isFirst.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    isFirst.current = false;
    row.current.scrollTo({
      left: child.offsetLeft - (row.current.clientWidth - child.clientWidth) / 2,
      behavior: isCalm ? 'auto' : 'smooth',
    });
  }, [index]);
  return row;
}

/** A row of covers to swipe. Tapping one pulls it out. */
function CoversControl({ albums, sections, place, at, onGo }: ControlProps) {
  const row = useKeepInView(at);
  return (
    <div className={`${BAR} pb-3 pt-3`}>
      <p className="px-4 text-sm font-semibold text-white">Tap a cover to pull it out</p>
      <div ref={row} role="group" aria-label="Your records" className="no-scrollbar relative flex gap-2 overflow-x-auto px-4 py-2">
        {albums.map((album, index) => {
          const starts = sections.find(({ start }) => start === index);
          return (
            <button
              key={album.id}
              type="button"
              aria-label={`${album.title} by ${album.artist}`}
              aria-current={index === place || undefined}
              onClick={() => onGo(index)}
              className={`relative shrink-0 rounded-lg transition-opacity ${
                index === place ? 'ring-3 ring-vinyl-accent' : place === undefined ? '' : 'opacity-70'
              }`}
            >
              <AlbumCover urls={albumCoverUrls(album)} className="h-18 w-18" />
              {starts && (
                <span className="absolute left-1 top-1 rounded-md bg-vinyl-950 px-1.5 text-xs font-bold leading-5 text-white">{starts.text}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const MOST_SPINES = 8;

/** The shelf's dividers as big buttons, each with the spines behind it. */
function LettersControl({ sections, colours, place, at, onGo }: ControlProps) {
  const current = place === undefined ? undefined : sectionAt(sections, at);
  const row = useKeepInView(Math.max(0, sections.indexOf(sectionAt(sections, at) as BrowseSection)));
  return (
    <div className={`${BAR} pb-3 pt-3`}>
      <p className="px-4 text-sm font-semibold text-white">Jump to</p>
      <div ref={row} role="group" aria-label="Jump to a part of the shelf" className="no-scrollbar relative flex gap-2 overflow-x-auto px-4 pt-2">
        {sections.map((section) => (
          <button
            key={section.text}
            type="button"
            aria-label={`${section.text}, ${section.end - section.start} ${section.end - section.start === 1 ? 'record' : 'records'}`}
            aria-current={section === current || undefined}
            onClick={() => onGo(section.start)}
            className={`flex h-16 min-w-14 shrink-0 flex-col items-center justify-between rounded-xl border px-2 pb-2 pt-1.5 text-xl font-bold transition-colors ${
              section === current
                ? 'border-vinyl-accent bg-vinyl-accent text-vinyl-950'
                : 'border-white/40 bg-white/5 text-white hover:bg-white/15'
            }`}
          >
            {section.text}
            <span aria-hidden="true" className="flex h-4 gap-px">
              {colours.slice(section.start, Math.min(section.end, section.start + MOST_SPINES)).map((colour, index) => (
                <span key={index} className="w-1 rounded-[1px] ring-1 ring-white/20" style={{ backgroundColor: colour }} />
              ))}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
