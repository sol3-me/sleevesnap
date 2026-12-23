import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useShelfSettings } from '../../hooks/useShelfSettings';
import type { Album } from '../../lib/albums';
import { arrangeShelf } from '../../lib/shelf/arrange';
import { ORNAMENTS } from '../../lib/shelf/artwork';
import { rememberedColours } from '../../lib/shelf/covers';
import { pressingDetails, toPressings } from '../../lib/shelf/pressings';
import { createShelfScene, type ShelfScene, type ShelfSelection } from '../../lib/shelf/scene';
import { shownSettings, type ShelfSettings } from '../../lib/shelf/settings';
import { Icons } from '../Icons';
import { Gatefold } from './Gatefold';
import { RecordEditor } from './RecordEditor';
import { ShelfCustomise } from './ShelfCustomise';
import { VinylDisc } from './VinylDisc';

const STAGE_BUTTON =
  'flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-vinyl-950/80 text-white shadow-lg shadow-black/40 backdrop-blur-sm transition-colors hover:bg-vinyl-950';
const QUIET_BUTTON =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-white/10 hover:text-white';

/** Coming back from an album's page puts you where you left off. */
let lastRecordId: string | undefined;

interface RecordShelfProps {
  /** In the order the grid shows them, which the shelf follows when it has no dividers. */
  albums: Album[];
  heading: any;
  /** Customising takes over the whole page. */
  isCustomising: boolean;
  onCustomise: (isCustomising: boolean) => void;
}

/** The collection as a bookcase to flick through, above the grid. */
export function RecordShelf({ albums, heading, isCustomising, onCustomise }: RecordShelfProps) {
  const { shelf, isLoading, change } = useShelfSettings();
  const isEmpty = albums.length === 0;

  const header = (
    <div className="mb-3 flex items-center gap-2">
      <div className="min-w-0 flex-1">{heading}</div>
      {shelf && !shelf.show && !isEmpty && (
        <button
          type="button"
          className="min-h-11 rounded-full border border-white/10 bg-white/5 px-4 text-sm font-semibold text-white hover:bg-white/10"
          onClick={() => change({ show: true })}
        >
          Show shelf
        </button>
      )}
    </div>
  );

  if (isLoading && !isEmpty) {
    return (
      <>
        {header}
        <div className="-mx-4 mb-8 h-[60vh] animate-pulse bg-white/5 md:mx-0 md:rounded-3xl" />
      </>
    );
  }
  if (!shelf?.show || isEmpty) return header;
  return (
    <section aria-label="Record shelf" className="mb-6 md:mb-8">
      {isCustomising ? (
        <div className="mb-3 flex items-center gap-2">
          <h2 className="min-w-0 flex-1 text-2xl font-bold leading-tight tracking-tight text-white md:text-3xl">Customise your shelf</h2>
          <button
            type="button"
            className="min-h-11 rounded-full bg-vinyl-accent px-5 text-sm font-semibold text-vinyl-950 hover:bg-vinyl-accent-soft"
            onClick={() => onCustomise(false)}
          >
            Done
          </button>
        </div>
      ) : (
        header
      )}
      <Shelf albums={albums} shelf={shelf} change={change} isCustomising={isCustomising} onCustomise={onCustomise} />
      {isCustomising && (
        <ShelfCustomise
          shelf={shelf}
          change={change}
          onHide={() => {
            change({ show: false });
            onCustomise(false);
          }}
        />
      )}
    </section>
  );
}

interface ShelfProps {
  albums: Album[];
  shelf: ShelfSettings;
  change: (update: Partial<ShelfSettings>) => void;
  isCustomising: boolean;
  onCustomise: (isCustomising: boolean) => void;
}

function Shelf({ albums, shelf, change, isCustomising, onCustomise }: ShelfProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const sceneRef = useRef<ShelfScene | null>(null);
  const [selection, setSelection] = useState<ShelfSelection | null>(null);
  const [isZoomedOut, setIsZoomedOut] = useState(true);
  const [heldId, setHeldId] = useState<string>();
  const [editingId, setEditingId] = useState<string>();

  const { dividers, dividersBy } = shelf;
  const pressings = useMemo(() => toPressings(albums), [albums]);
  const arranged = useMemo(() => arrangeShelf(pressings, { dividers, dividersBy }), [pressings, dividers, dividersBy]);
  const shown = useMemo(() => shownSettings(shelf), [shelf]);
  const find = (id: string | null | undefined) => (id ? pressings.find((pressing) => pressing.id === id) : undefined);
  const playing = find(shown.playing);
  // The selection may be from before an edit.
  const selected = find(selection?.album.id);
  const held = find(heldId);
  const editing = find(editingId);
  const canPlay = !shelf.justRecords;

  // The scene outlives renders, so its events go through here to reach the latest props.
  const latest = useRef({ change, picks: shelf.picks });
  latest.current = { change, picks: shelf.picks };

  useEffect(() => {
    const [stage, canvas, scroller, track] = [stageRef.current, canvasRef.current, scrollerRef.current, trackRef.current];
    if (!stage || !canvas || !scroller || !track) return;
    const scene = createShelfScene(
      { stage, canvas, scroller, track },
      {
        onSelect(next) {
          setSelection(next);
          if (next) lastRecordId = next.album.id;
          const slider = sliderRef.current;
          // While it's being dragged, the slider leads and the shelf follows.
          if (!slider || !next || slider.matches(':active')) return;
          slider.max = String(Math.max(0, next.count - 1));
          slider.value = String(next.place);
        },
        onZoom: setIsZoomedOut,
        onPickUp: ({ id }) => setHeldId(id),
        onPlay: ({ id }) => latest.current.change({ playing: id }),
        onEdit: ({ id }) => setEditingId(id),
        onSwap(spot, current) {
          const names = Object.keys(ORNAMENTS);
          const next = names[(names.indexOf(current) + 1) % names.length];
          latest.current.change({ picks: { ...latest.current.picks, [spot]: next } });
        },
      },
    );
    sceneRef.current = scene;
    setIsZoomedOut(true);
    return () => {
      sceneRef.current = null;
      scene.destroy();
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.update({ ...arranged, settings: shown, isEditing: isCustomising, heldId, startAt: lastRecordId });
  }, [arranged, shown, isCustomising, heldId]);

  useEffect(() => {
    if (isCustomising) sceneRef.current?.setZoomedOut(true);
  }, [isCustomising]);

  return (
    <div
      className={`-mx-4 overflow-hidden bg-vinyl-850 md:mx-0 md:rounded-3xl md:border md:border-white/5 ${
        isCustomising ? 'sticky top-0 z-10 shadow-xl shadow-black/60' : ''
      }`}
    >
      <div ref={stageRef} className="relative overflow-hidden" style={{ backgroundColor: shown.wall, height: '40vh' }}>
        <canvas ref={canvasRef} className="absolute inset-x-0 top-0 block w-full" />
        <div
          ref={scrollerRef}
          tabIndex={0}
          role="group"
          aria-label="Your records. Swipe or use the arrow keys, and press Enter to look inside one."
          className="no-scrollbar absolute inset-0 cursor-grab select-none overflow-x-auto overflow-y-hidden focus-visible:-outline-offset-4"
          style={{ scrollSnapType: 'x mandatory' }}
        >
          <div ref={trackRef} className="relative h-full" />
        </div>
        <div className="absolute right-2 top-2 flex flex-col gap-2 md:right-3 md:top-3 md:flex-row">
          <StageButton
            label={isZoomedOut ? 'Zoom in' : 'Zoom out'}
            icon={isZoomedOut ? <Icons.ZoomIn /> : <Icons.ZoomOut />}
            onClick={() => sceneRef.current?.setZoomedOut(!isZoomedOut)}
          />
          {!isCustomising && (
            <>
              <StageButton label="Customise your shelf" icon={<Icons.Pencil />} onClick={() => onCustomise(true)} />
              <StageButton
                label={shelf.expanded ? 'Make the shelf smaller' : 'Make the shelf bigger'}
                icon={shelf.expanded ? <Icons.Contract /> : <Icons.Expand />}
                onClick={() => change({ expanded: !shelf.expanded })}
              />
            </>
          )}
        </div>
      </div>

      <div className={`px-3 pb-3 md:px-4 ${isCustomising ? 'hidden' : ''}`}>
        <div className="flex items-center">
          <button type="button" aria-label="Previous record" className={QUIET_BUTTON} onClick={() => sceneRef.current?.step(-1)}>
            <Icons.ChevronLeft />
          </button>
          <input
            ref={sliderRef}
            type="range"
            min="0"
            step="1"
            defaultValue="0"
            aria-label="Jump to a record"
            aria-valuetext={
              selected && selection ? `${selected.title} by ${selected.artist}, ${selection.place + 1} of ${selection.count}` : undefined
            }
            className="h-11 min-w-0 flex-1 accent-vinyl-accent"
            onInput={(event: { currentTarget: HTMLInputElement }) => sceneRef.current?.scrub(event.currentTarget.valueAsNumber)}
          />
          <button type="button" aria-label="Next record" className={QUIET_BUTTON} onClick={() => sceneRef.current?.step(1)}>
            <Icons.ChevronRight />
          </button>
        </div>

        <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {canPlay && (
              <button
                type="button"
                aria-label={selected ? `Play ${selected.title}` : 'Play'}
                title="Play this record"
                disabled={!selected || selected.id === playing?.id}
                onClick={() => selected && change({ playing: selected.id })}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-vinyl-accent text-vinyl-950 transition-transform hover:bg-vinyl-accent-soft active:scale-90 disabled:opacity-40"
              >
                <Icons.Play />
              </button>
            )}
            <div aria-live="polite" className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold leading-snug text-white">{selected?.title ?? '\u00a0'}</p>
              <p className="truncate text-sm text-gray-400">
                {selected ? [selected.artist, pressingDetails(selected.cover)].filter(Boolean).join(' · ') : '\u00a0'}
              </p>
            </div>
            {selected && (
              <Link
                to="/albums/$albumId"
                params={{ albumId: selected.id }}
                className="inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-full pl-3 pr-1.5 text-sm font-semibold text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                Album page <Icons.ChevronRight />
              </Link>
            )}
          </div>

          {playing && (
            <div className="flex min-w-0 items-center rounded-full bg-white/5 md:max-w-[40%]">
              <button
                type="button"
                aria-label={`Now playing: ${playing.title}. Look inside`}
                onClick={() => setHeldId(playing.id)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-full p-1 pr-2 text-left hover:bg-white/5"
              >
                <VinylDisc look={playing.cover.vinyl} label={rememberedColours(playing)} isSpinning pixels={100} className="h-10 w-10 shrink-0" />
                <span className="min-w-0">
                  <span className="block text-xs text-gray-400">Now playing</span>
                  <span className="block truncate text-sm font-semibold text-white">{playing.title}</span>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Take ${playing.title} off the player`}
                title="Take it off"
                className={QUIET_BUTTON}
                onClick={() => change({ playing: null })}
              >
                <Icons.Eject />
              </button>
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap border-t border-white/5 pt-2 md:gap-2 md:pt-3">
          <ShelfToggle label="Dividers" isOn={shelf.dividers} onChange={(isOn) => change({ dividers: isOn })} />
          <ShelfToggle
            label="Decorations"
            isOn={shown.decorations}
            // Turning them on has to bring them back from "Just the records" too.
            onChange={(isOn) => change(isOn ? { decorations: true, justRecords: false } : { decorations: false })}
          />
          <ShelfToggle label="Just records" isOn={shelf.justRecords} onChange={(justRecords) => change({ justRecords })} />
        </div>
      </div>

      {held && (
        <Gatefold
          key={held.id}
          pressing={held}
          sleeveOnScreen={() => sceneRef.current?.sleeveOnScreen(held.id)}
          isPlaying={held.id === playing?.id}
          onPlay={canPlay ? () => change({ playing: held.id }) : undefined}
          onTakeOff={() => change({ playing: null })}
          onEdit={() => setEditingId(held.id)}
          onClose={() => setHeldId(undefined)}
        />
      )}
      {editing && <RecordEditor key={editing.id} pressing={editing} onClose={() => setEditingId(undefined)} />}
    </div>
  );
}

function StageButton({ label, icon, onClick }: { label: string; icon: any; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} className={STAGE_BUTTON} onClick={onClick}>
      {icon}
    </button>
  );
}

function ShelfToggle({ label, isOn, onChange }: { label: string; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      onClick={() => onChange(!isOn)}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-1.5 text-xs font-medium md:gap-2 md:pr-3 md:text-sm transition-colors hover:bg-white/5 ${isOn ? 'text-white' : 'text-gray-400'}`}
    >
      <span className={`flex h-5 w-9 rounded-full p-0.5 transition-colors ${isOn ? 'bg-vinyl-accent' : 'bg-white/20'}`}>
        <span className={`h-4 w-4 rounded-full bg-white transition-transform ${isOn ? 'translate-x-4' : ''}`} />
      </span>
      {label}
    </button>
  );
}
