import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import React, { useEffect, useRef, useState } from 'react';
import { useDialog } from '../../hooks/useDialog';
import { albumCoverUrls, type Album } from '../../lib/albums';
import { inkOn, shade } from '../../lib/shelf/colour';
import { rememberedColours } from '../../lib/shelf/covers';
import { clamp } from '../../lib/shelf/motion';
import { pressingDetails } from '../../lib/shelf/pressings';
import { songLength, toSides } from '../../lib/songs';
import { getRecordDetails } from '../../services/storageService';
import { AlbumCover } from '../AlbumCover';
import { Icons } from '../Icons';
import { VinylDisc } from './VinylDisc';

const PICK_UP_MS = 480;
const OPEN_MS = 750;
const EDGE = 16;
/** How much of the vinyl sticks out on the right, as a share of a page. */
const VINYL_OUT = 0.42;
const BUTTON =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-current/30 px-3.5 text-sm font-semibold transition-colors hover:bg-current/10';

interface GatefoldProps {
  /** One pressing, from toPressings. */
  pressing: Album;
  /** Where its sleeve is in the window, asked again when it's put back. */
  sleeveOnScreen: () => DOMRect | undefined;
  isPlaying: boolean;
  /** Missing when there's nothing to play it on. */
  onPlay?: () => void;
  onTakeOff: () => void;
  onEdit: () => void;
  onClose: () => void;
}

/** Picks a sleeve up off the shelf and opens it, to read what's inside. */
export const Gatefold: React.FC<GatefoldProps> = ({ pressing, sleeveOnScreen, isPlaying, onPlay, onTakeOff, onEdit, onClose }: GatefoldProps) => {
  const record = pressing.cover;
  const [isOpen, setIsOpen] = useState(false);
  const isClosing = useRef(false);
  const sleeveRef = useRef<HTMLDivElement>(null);
  const [start] = useState(sleeveOnScreen);
  const layout = useBookLayout(start);
  const { isStacked, page, left, top } = layout;
  const colours = rememberedColours(pressing);
  const ink = inkOn(colours.main);

  /** Shrinks the closed sleeve to where it stands on the shelf, or the other way round. */
  const fly = (to: 'hand' | 'shelf') => {
    const from = to === 'hand' ? start : sleeveOnScreen();
    const sleeve = sleeveRef.current;
    if (!sleeve || !from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
    const x = left + (isStacked ? 0 : page);
    const y = top + (isStacked ? page : 0);
    const onShelf = { transform: `translate(${from.left - x}px, ${from.top - y}px) scale(${from.width / page})` };
    const inHand = { transform: 'none' };
    return sleeve
      .animate(to === 'hand' ? [onShelf, inHand] : [inHand, onShelf], { duration: PICK_UP_MS, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' })
      .finished.then(() => {}, () => {});
  };

  useEffect(() => {
    void fly('hand');
    const timer = setTimeout(() => setIsOpen(true), start ? PICK_UP_MS * 0.7 : 30);
    return () => clearTimeout(timer);
  }, []);

  /** Folds it shut and puts it back before doing anything else. */
  const putBack = (then: () => void) => {
    if (isClosing.current) return;
    isClosing.current = true;
    setIsOpen(false);
    setTimeout(() => void fly('shelf').then(then), OPEN_MS * 0.7);
  };
  const close = () => putBack(onClose);
  const dialogRef = useDialog(close);

  const turn = isStacked ? 'rotateX' : 'rotateY';
  const shut = isStacked ? 180 : -180;
  const facts = [
    ['Album from', pressing.year],
    ['Your pressing', pressingDetails(record)],
    ['Genre', record.genres?.slice(0, 3).join(', ')],
  ].filter(([, value]) => value);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 transition-opacity" onClick={close}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`${pressing.title} by ${pressing.artist}`}
        onClick={(event: Event) => event.stopPropagation()}
        className="absolute outline-none"
        style={{ left, top, width: isStacked ? page : page * 2, height: isStacked ? page * 2 : page, perspective: 1800 }}
      >
        <div
          ref={sleeveRef}
          className="absolute"
          style={{ width: page, height: page, right: 0, bottom: 0, transformStyle: 'preserve-3d', transformOrigin: '0 0' }}
        >
          {!isStacked && (
            <div
              className="absolute inset-[2.5%] transition-transform ease-out motion-reduce:transition-none"
              style={{ transitionDuration: `${OPEN_MS}ms`, transform: `translateX(${isOpen ? VINYL_OUT * 100 : 0}%)` }}
            >
              <VinylDisc look={record.vinyl} label={colours} isSpinning={isPlaying} className="h-full w-full" />
            </div>
          )}

          <div
            className="absolute inset-0 overflow-y-auto overscroll-contain p-5 shadow-2xl shadow-black/60"
            style={{ backgroundColor: shade(colours.main, 0.92), color: ink, scrollbarWidth: 'thin', scrollbarColor: `${ink}55 transparent` }}
          >
            <Songs recordId={record.id} isExact={Boolean(record.musicBrainzId)} />
          </div>

          <div
            className="absolute inset-0 transition-transform motion-reduce:transition-none"
            style={{
              transitionDuration: `${OPEN_MS}ms`,
              transitionTimingFunction: 'cubic-bezier(.45,.05,.3,1)',
              transformStyle: 'preserve-3d',
              transformOrigin: isStacked ? 'top' : 'left',
              transform: `${turn}(${isOpen ? shut : 0}deg)`,
            }}
          >
            <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden' }}>
              <AlbumCover urls={albumCoverUrls(pressing)} className="h-full w-full rounded-none" />
            </div>
            <div
              className="absolute inset-0 flex flex-col overflow-y-auto p-5"
              style={{ backfaceVisibility: 'hidden', transform: `${turn}(180deg)`, backgroundColor: colours.main, color: ink }}
              inert={!isOpen}
            >
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="text-2xl font-bold leading-tight tracking-tight">{pressing.title}</h2>
                  <p className="mt-1 text-base opacity-85">{pressing.artist}</p>
                </div>
                <button type="button" onClick={close} aria-label="Put the sleeve back" className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-current/10">
                  <Icons.X />
                </button>
              </div>
              <div className="my-4 flex flex-1 items-start gap-3">
                <dl className="min-w-0 flex-1 space-y-2 text-sm">
                  {facts.map(([name, value]) => (
                    <div key={name}>
                      <dt className="text-xs opacity-70">{name}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                  <LabelFacts recordId={record.id} />
                </dl>
                {isStacked && <VinylDisc look={record.vinyl} label={colours} isSpinning={isPlaying} className="h-28 w-28 shrink-0" />}
              </div>
              <div className="flex flex-wrap gap-2">
                {isPlaying ? (
                  <button type="button" className={BUTTON} onClick={() => putBack(() => { onClose(); onTakeOff(); })}>
                    <Icons.Eject /> Take it off
                  </button>
                ) : (
                  onPlay && (
                    <button type="button" className={BUTTON} onClick={() => putBack(() => { onClose(); onPlay(); })}>
                      <Icons.Play /> Play
                    </button>
                  )
                )}
                <button type="button" className={BUTTON} onClick={() => putBack(() => { onClose(); onEdit(); })}>
                  <Icons.Pencil /> Edit
                </button>
                <Link to="/albums/$albumId" params={{ albumId: record.id }} className={BUTTON}>
                  Album page <Icons.ChevronRight />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Two pages side by side near the sleeve, or one above the other on a narrow screen. */
function useBookLayout(from: DOMRect | undefined) {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const measure = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const isStacked = size.width < 768;
  if (isStacked) {
    const page = Math.floor(Math.min(size.width - EDGE * 2, (size.height - EDGE * 2) / 2, 380));
    return { isStacked, page, left: (size.width - page) / 2, top: (size.height - page * 2) / 2 };
  }
  const page = Math.floor(Math.min(360, (size.width - EDGE * 2) / (2 + VINYL_OUT), size.height - EDGE * 2));
  const middle = from ? from.left + from.width / 2 : size.width / 2;
  const centre = from ? from.top + from.height / 2 : size.height / 2;
  return {
    isStacked,
    page,
    left: clamp(middle - page, EDGE, size.width - EDGE - page * (2 + VINYL_OUT)),
    top: clamp(centre - page / 2, EDGE, size.height - EDGE - page),
  };
}

const useRecordDetails = (id: string) =>
  useQuery({ queryKey: ['record-details', id], queryFn: () => getRecordDetails(id), staleTime: Infinity, retry: false });

function LabelFacts({ recordId }: { recordId: string }) {
  const { data } = useRecordDetails(recordId);
  const label = [data?.label, data?.catalogNumber].filter(Boolean).join(' · ');
  if (!label) return null;
  return (
    <div>
      <dt className="text-xs opacity-70">Label</dt>
      <dd>{label}</dd>
    </div>
  );
}

function Songs({ recordId, isExact }: { recordId: string; isExact: boolean }) {
  const { data, isFetching, refetch } = useRecordDetails(recordId);
  if (!data) {
    return isFetching ? (
      <p className="animate-pulse text-sm opacity-75">Reading the track list…</p>
    ) : (
      <div className="text-sm">
        <p className="mb-3">The songs couldn't be loaded from MusicBrainz.</p>
        <button type="button" className={BUTTON} onClick={() => void refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (data.songs.length === 0) return <p className="text-sm opacity-75">MusicBrainz has no track list for this one.</p>;
  return (
    <>
      {!isExact && <p className="mb-3 text-xs opacity-75">From another vinyl edition. Pick yours on the album page.</p>}
      {toSides(data.songs).map(({ heading, songs }) => (
        <section key={heading} className="mb-4">
          {heading && <h3 className="mb-1 text-sm font-bold">{heading}</h3>}
          <ol>
            {songs.map(({ disc, number, title, seconds }) => (
              <li key={`${disc}/${number}`} className="flex items-baseline gap-3 py-1 text-sm">
                <span className="w-6 shrink-0 tabular-nums opacity-65">{number}</span>
                <span className="min-w-0 flex-1">{title}</span>
                <span className="tabular-nums opacity-65">{songLength(seconds)}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </>
  );
}
