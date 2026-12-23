import { useQuery } from '@tanstack/react-query';
import React, { useEffect, useRef, useState } from 'react';
import { useDialog } from '../../hooks/useDialog';
import { albumCoverUrls, type Album } from '../../lib/albums';
import { inkOn, shade } from '../../lib/shelf/colour';
import { rememberedColours } from '../../lib/shelf/covers';
import { clamp, ease, mix } from '../../lib/shelf/motion';
import { openSleeve, VINYL_OUT } from '../../lib/shelf/openSleeve';
import { pressingDetails } from '../../lib/shelf/pressings';
import { songLength, toSides } from '../../lib/songs';
import { getRecordDetails } from '../../services/storageService';
import { AlbumCover } from '../AlbumCover';
import { Icons } from '../Icons';
import { VinylDisc } from './VinylDisc';

const PICK_UP_MS = 520;
const OPEN_MS = 750;

/** Open, then folding shut, then on its way back to where it stood. */
export type SleevePhase = 'open' | 'folding' | 'returning';

interface GatefoldProps {
  /** One pressing, from toPressings. */
  pressing: Album;
  stage: HTMLElement;
  /** How tall the stage is without a sleeve open. */
  usualHeight: () => number;
  phase: SleevePhase;
  /** Its record is on the player, which stands to the left. */
  isPlaying: boolean;
  /** Whether vinyl on the shelf spins. */
  isSpinning: boolean;
  /** Where its sleeve belongs in the window. The camera can be moving, so it's asked for on every frame. */
  sleeveOnScreen: () => DOMRect | undefined;
  onClose: () => void;
  onFolded: () => void;
  onReturned: () => void;
}

/** A sleeve picked up and opened on the stage, to read what's inside. Its vinyl sticks out, unless that's on the player. */
export const Gatefold: React.FC<GatefoldProps> = ({
  pressing,
  stage,
  usualHeight,
  phase,
  isPlaying,
  isSpinning,
  sleeveOnScreen,
  onClose,
  onFolded,
  onReturned,
}: GatefoldProps) => {
  const record = pressing.cover;
  const [isPickedUp, setIsPickedUp] = useState(false);
  const isOpen = isPickedUp && phase === 'open';
  const sleeveRef = useRef<HTMLDivElement>(null);
  /** 0 where it stands, 1 in the reader's hands. */
  const lifted = useRef(0);
  const contentsRef = useDialog(onClose);
  const { isStacked, page, left, top } = useOpenSleeve(stage, usualHeight, isPlaying);
  const colours = rememberedColours(pressing);
  const ink = inkOn(colours.main);

  // The front cover starts on the right-hand page, or the lower one.
  // Whole pixels keep the text sharp.
  const home = { x: Math.round(left) + (isStacked ? 0 : page), y: Math.round(top) + (isStacked ? page : 0), page };
  const latest = useRef({ home, sleeveOnScreen, onFolded, onReturned });
  latest.current = { home, sleeveOnScreen, onFolded, onReturned };

  /** Carries the closed sleeve between its place and the reader's hands. */
  const carry = (isPickingUp: boolean, then: () => void) => {
    let frame = 0;
    const startedAt = performance.now();
    // Changing your mind on the way up turns it round from there.
    const from = lifted.current;
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const move = () => {
      const done = isStill ? 1 : clamp((performance.now() - startedAt) / PICK_UP_MS, 0, 1);
      const inHand = mix(from, isPickingUp ? 1 : 0, ease(done));
      lifted.current = inHand;
      const sleeve = sleeveRef.current;
      const { home: hand, sleeveOnScreen: findSleeve } = latest.current;
      const place = findSleeve();
      if (sleeve && place) {
        const box = stage.getBoundingClientRect();
        const x = mix(place.left - box.left - hand.x, 0, inHand);
        const y = mix(place.top - box.top - hand.y, 0, inHand);
        sleeve.style.transform = inHand === 1 ? 'none' : `translate(${x}px, ${y}px) scale(${mix(place.width / hand.page, 1, inHand)})`;
      }
      // With its sleeve hidden on the shelf, there's nowhere for it to come from.
      if (sleeve) sleeve.style.opacity = place ? '1' : String(inHand);
      if (done < 1) frame = requestAnimationFrame(move);
      else then();
    };
    move();
    return () => cancelAnimationFrame(frame);
  };

  useEffect(() => {
    if (phase === 'open') return carry(true, () => setIsPickedUp(true));
    if (phase === 'returning') return carry(false, () => latest.current.onReturned());
    const timer = setTimeout(() => latest.current.onFolded(), isPickedUp ? OPEN_MS * 0.8 : 0);
    return () => clearTimeout(timer);
  }, [phase]);

  const turn = isStacked ? 'rotateX' : 'rotateY';
  const shut = isStacked ? 180 : -180;
  const facts = [
    ['Album from', pressing.year],
    ['Your pressing', pressingDetails(record)],
    ['Genre', record.genres?.slice(0, 3).join(', ')],
  ].filter(([, value]) => value);

  return (
    <div className={`absolute inset-0 z-10 transition-colors duration-500 ${isPlaying || phase === 'returning' ? '' : 'bg-black/45'}`} onClick={onClose}>
      <div
        ref={contentsRef}
        tabIndex={-1}
        role="group"
        aria-label={`Inside ${pressing.title} by ${pressing.artist}`}
        onClick={(event: Event) => event.stopPropagation()}
        className="absolute outline-none"
        style={{ left: home.x, top: home.y, width: page, height: page, perspective: 1800 }}
      >
        <div ref={sleeveRef} className="absolute inset-0" style={{ transformStyle: 'preserve-3d', transformOrigin: '0 0' }}>
          {/* Exactly as far out as on the shelf, so it doesn't jump when it's picked up or put back. */}
          {!isPlaying && (
            <div className="absolute inset-[2.5%]" style={{ transform: `translateX(${(VINYL_OUT / 0.95) * 100}%)` }}>
              <VinylDisc look={record.vinyl} label={colours} isSpinning={isSpinning} pixels={640} className="h-full w-full" />
            </div>
          )}
          <div
            className="absolute inset-0 overflow-y-auto overscroll-contain p-4 shadow-2xl shadow-black/60 md:p-5"
            style={{ backgroundColor: shade(colours.main, 0.92), color: ink, scrollbarWidth: 'thin', scrollbarColor: `${ink}55 transparent` }}
            inert={!isOpen}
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
              className="absolute inset-0 overflow-y-auto overscroll-contain p-4 md:p-5"
              style={{ backfaceVisibility: 'hidden', transform: `${turn}(180deg)`, backgroundColor: colours.main, color: ink }}
              inert={!isOpen}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold leading-tight tracking-tight md:text-2xl">{pressing.title}</h2>
                  <p className="mt-0.5 text-sm opacity-85 md:mt-1 md:text-base">{pressing.artist}</p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close the sleeve"
                  className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-current/10"
                >
                  <Icons.X />
                </button>
              </div>
              <dl className="mt-3 space-y-1.5 text-sm md:mt-4 md:space-y-2">
                {facts.map(([name, value]) => (
                  <div key={name}>
                    <dt className="text-xs opacity-70">{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
                <LabelFacts recordId={record.id} />
              </dl>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Follows the stage as the window changes size. */
function useOpenSleeve(stage: HTMLElement, usualHeight: () => number, isPlaying: boolean) {
  const measure = () => ({ width: stage.clientWidth, windowHeight: window.innerHeight, usual: usualHeight() });
  const [size, setSize] = useState(measure);
  useEffect(() => {
    const update = () => setSize(measure());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return openSleeve(size.width, size.windowHeight, isPlaying, size.usual);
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
        <button type="button" className="min-h-11 rounded-full border border-current/30 px-3.5 text-sm font-semibold hover:bg-current/10" onClick={() => void refetch()}>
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
