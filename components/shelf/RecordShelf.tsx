import { useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShelfSettings } from '../../hooks/useShelfSettings';
import type { Album } from '../../lib/albums';
import { arrangeShelf } from '../../lib/shelf/arrange';
import { ORNAMENTS } from '../../lib/shelf/artwork';
import { createShelfScene, type ShelfScene, type ShelfSelection } from '../../lib/shelf/scene';
import { shownSettings, type ShelfSettings } from '../../lib/shelf/settings';
import { ShelfCustomise } from './ShelfCustomise';

const BUTTON =
  'min-h-11 items-center justify-center rounded-full border border-white/10 bg-white/5 font-semibold text-white transition-colors hover:bg-white/10 disabled:cursor-default disabled:opacity-40';
const PILL = `${BUTTON} inline-flex px-4 text-sm`;
const ARROW = `${BUTTON} hidden w-11 text-xl md:inline-flex`;
const ACCENT_PILL =
  'inline-flex min-h-11 items-center justify-center rounded-full bg-vinyl-accent px-4 text-sm font-semibold text-vinyl-950 transition-colors hover:bg-vinyl-accent-soft';

/** Coming back from an album's page puts you where you left off. */
let lastAlbumId: string | undefined;

interface RecordShelfProps {
  /** In the order the grid shows them, which the shelf follows when it has no dividers. */
  albums: Album[];
  heading: any;
}

/** The collection as a bookcase to flick through, above the grid. */
export function RecordShelf({ albums, heading }: RecordShelfProps) {
  const { shelf, isLoading, change } = useShelfSettings();
  const [isEditing, setIsEditing] = useState(false);
  const [isZoomedOut, setIsZoomedOut] = useState(true);
  const sceneRef = useRef<ShelfScene | null>(null);
  const isShown = shelf !== undefined && shelf.show && albums.length > 0;

  const header = (
    <div className="mb-3 flex items-center gap-2">
      <div className="min-w-0 flex-1">{heading}</div>
      {isShown && (
        <button type="button" className={PILL} onClick={() => sceneRef.current?.setZoomedOut(!isZoomedOut)}>
          {isZoomedOut ? 'Zoom in' : 'Zoom out'}
        </button>
      )}
      {isShown && (
        <button
          type="button"
          className={ACCENT_PILL}
          aria-expanded={isEditing}
          onClick={() => {
            setIsEditing(!isEditing);
            if (!isEditing) sceneRef.current?.setZoomedOut(true);
          }}
        >
          {isEditing ? 'Done' : 'Customise'}
        </button>
      )}
      {shelf && !shelf.show && albums.length > 0 && (
        <button type="button" className={PILL} onClick={() => change({ show: true })}>
          Show shelf
        </button>
      )}
    </div>
  );

  if (isLoading && albums.length > 0) {
    return (
      <>
        {header}
        <div className="-mx-4 mb-8 h-[75vh] animate-pulse bg-white/5 md:mx-0 md:rounded-3xl" />
      </>
    );
  }
  if (!isShown || !shelf) return header;
  return (
    <section aria-label="Record shelf" className="mb-5 md:mb-8">
      {header}
      <ShelfStage
        albums={albums}
        shelf={shelf}
        change={change}
        isEditing={isEditing}
        onZoom={setIsZoomedOut}
        sceneRef={sceneRef}
        onHide={() => {
          setIsEditing(false);
          change({ show: false });
        }}
      />
    </section>
  );
}

interface ShelfStageProps {
  albums: Album[];
  shelf: ShelfSettings;
  change: (update: Partial<ShelfSettings>) => void;
  isEditing: boolean;
  onZoom: (isZoomedOut: boolean) => void;
  onHide: () => void;
  sceneRef: { current: ShelfScene | null };
}

function ShelfStage({ albums, shelf, change, isEditing, onZoom, onHide, sceneRef }: ShelfStageProps) {
  const navigate = useNavigate();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<ShelfSelection | null>(null);

  const { dividers, dividersBy } = shelf;
  const arranged = useMemo(() => arrangeShelf(albums, { dividers, dividersBy }), [albums, dividers, dividersBy]);
  const shown = useMemo(() => shownSettings(shelf), [shelf]);
  const playing = shown.playing ? albums.find(({ id }) => id === shown.playing) : undefined;

  // The scene outlives renders, so its events go through here to reach the latest props.
  const events = useRef({ change, navigate, onZoom, picks: shelf.picks });
  events.current = { change, navigate, onZoom, picks: shelf.picks };

  useEffect(() => {
    const [stage, canvas, scroller, track] = [stageRef.current, canvasRef.current, scrollerRef.current, trackRef.current];
    if (!stage || !canvas || !scroller || !track) return;
    const scene = createShelfScene(
      { stage, canvas, scroller, track },
      {
        onSelect(next) {
          setSelection(next);
          if (next) lastAlbumId = next.album.id;
          const slider = sliderRef.current;
          // While it's being dragged, the slider leads and the shelf follows.
          if (!slider || !next || slider.matches(':active')) return;
          slider.max = String(Math.max(0, next.count - 1));
          slider.value = String(next.place);
        },
        onZoom: (isOut) => events.current.onZoom(isOut),
        onOpen: ({ id }) => void events.current.navigate({ to: '/albums/$albumId', params: { albumId: id } }),
        onSwap(spot, current) {
          const names = Object.keys(ORNAMENTS);
          const next = names[(names.indexOf(current) + 1) % names.length];
          events.current.change({ picks: { ...events.current.picks, [spot]: next } });
        },
      },
    );
    sceneRef.current = scene;
    events.current.onZoom(true);
    return () => {
      sceneRef.current = null;
      scene.destroy();
    };
  }, [sceneRef]);

  useEffect(() => {
    sceneRef.current?.update({ ...arranged, settings: shown, isEditing, startAt: lastAlbumId });
  }, [sceneRef, arranged, shown, isEditing]);

  const album = selection?.album;
  return (
    <>
      <div
        ref={stageRef}
        className={`relative -mx-4 overflow-hidden md:mx-0 md:rounded-3xl ${isEditing ? 'sticky top-0 z-10 shadow-xl shadow-black/60' : ''}`}
        style={{ backgroundColor: shown.wall, height: '60vh' }}
      >
        <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
        <div
          ref={scrollerRef}
          tabIndex={0}
          role="group"
          aria-label="Your records. Swipe or use the arrow keys, and press Enter to open one."
          className="no-scrollbar absolute inset-0 cursor-grab select-none overflow-x-auto overflow-y-hidden focus-visible:-outline-offset-4"
          style={{ scrollSnapType: 'x mandatory' }}
        >
          <div ref={trackRef} className="relative h-full" />
        </div>
      </div>

      <div className="mx-auto mt-3 grid max-w-xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-y-2">
        <button type="button" aria-label="Previous record" className={ARROW} onClick={() => sceneRef.current?.step(-1)}>
          ‹
        </button>
        <div aria-live="polite" className="min-w-0 md:text-center">
          <p className="truncate text-lg font-semibold leading-snug text-white">{album?.title ?? ' '}</p>
          <p className="truncate text-sm text-gray-400">{album ? [album.artist, album.year].filter(Boolean).join(' · ') : ' '}</p>
        </div>
        <button type="button" aria-label="Next record" className={ARROW} onClick={() => sceneRef.current?.step(1)}>
          ›
        </button>
        {!shelf.justRecords && (
          <button
            type="button"
            className={`${PILL} md:order-last md:col-span-3 md:justify-self-center`}
            disabled={!album || album.id === playing?.id}
            onClick={() => album && change({ playing: album.id })}
          >
            Play this record
          </button>
        )}
        <input
          ref={sliderRef}
          type="range"
          min="0"
          step="1"
          defaultValue="0"
          aria-label="Jump to a record"
          aria-valuetext={album && selection ? `${album.title} by ${album.artist}, ${selection.place + 1} of ${selection.count}` : undefined}
          className="col-span-full h-8 w-full accent-vinyl-accent"
          onInput={(event: { currentTarget: HTMLInputElement }) => sceneRef.current?.scrub(event.currentTarget.valueAsNumber)}
        />
        {playing && (
          <p className="col-span-full flex items-center gap-2 text-sm text-gray-400 md:order-last md:justify-center">
            <span className="min-w-0 truncate">
              Playing <b className="font-semibold text-white">{playing.title}</b>
            </span>
            <button type="button" className={`${PILL} shrink-0`} onClick={() => change({ playing: null })}>
              Take it off
            </button>
          </p>
        )}
      </div>

      {isEditing && <ShelfCustomise shelf={shelf} change={change} album={album} onHide={onHide} />}
    </>
  );
}
