import { useEffect, useMemo, useRef, useState } from 'react';
import { useShelfSettings } from '../../hooks/useShelfSettings';
import type { Album } from '../../lib/albums';
import { arrangeShelf, shelfLabel, tabStops } from '../../lib/shelf/arrange';
import { ORNAMENTS } from '../../lib/shelf/artwork';
import { toPressings } from '../../lib/shelf/pressings';
import { createShelfScene, type ShelfScene, type ShelfSelection, type ShelfSpot } from '../../lib/shelf/scene';
import { shownSettings, type ShelfSettings } from '../../lib/shelf/settings';
import { Icons } from '../Icons';
import { Gatefold, type SleevePhase } from './Gatefold';
import { RecordEditor } from './RecordEditor';
import { ShelfCustomise } from './ShelfCustomise';
import { DividerTabs, SpineStrip } from './ShelfNavigation';
import { ShelfPanel } from './ShelfPanel';

const STAGE_BUTTON =
  'flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-vinyl-950/80 text-white shadow-lg shadow-black/40 backdrop-blur-sm transition-colors hover:bg-vinyl-950';

/** Coming back from an album's page puts you where you left off. */
let lastRecordId: string | undefined;

/** What the covers below need to follow the shelf. */
export interface ShelfInView {
  /** For example "J to U", or empty without dividers. */
  label: string;
  /** The pressings on the shelf you're at. */
  pressings: Album[];
  /** The one that's out. */
  selectedId?: string;
  /** Pulls a record out of the shelf. */
  goTo: (recordId: string) => void;
}

interface RecordShelfProps {
  /** The order the shelf follows when it has no dividers. */
  albums: Album[];
  heading: any;
  /** Customising takes over the whole page. */
  isCustomising: boolean;
  onCustomise: (isCustomising: boolean) => void;
  /** A record to pull out, such as one that was just added. */
  highlight?: string;
  /** The covers. They get nothing to follow while the shelf is hidden. */
  children: (shelf: ShelfInView | null) => any;
}

/** The collection as a bookcase to flick through, with the covers of whichever shelf you're at below. */
export function RecordShelf({ albums, heading, isCustomising, onCustomise, highlight, children }: RecordShelfProps) {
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
  if (!shelf?.show || isEmpty) {
    return (
      <>
        {header}
        {children(null)}
      </>
    );
  }
  return (
    <section aria-label="Record shelf">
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
      <Shelf albums={albums} shelf={shelf} change={change} isCustomising={isCustomising} onCustomise={onCustomise} highlight={highlight}>
        {children}
      </Shelf>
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

interface ShelfProps extends Pick<RecordShelfProps, 'albums' | 'isCustomising' | 'onCustomise' | 'highlight' | 'children'> {
  shelf: ShelfSettings;
  change: (update: Partial<ShelfSettings>) => void;
}

function Shelf({ albums, shelf, change, isCustomising, onCustomise, highlight, children }: ShelfProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ShelfScene | null>(null);
  const [selection, setSelection] = useState<ShelfSelection | null>(null);
  const [spot, setSpot] = useState<ShelfSpot>('player');
  const [inHand, setInHand] = useState<{ id: string; phase: SleevePhase }>();
  const afterClosing = useRef<(() => void) | undefined>(undefined);
  const [editingId, setEditingId] = useState<string>();
  /** Goes up when the scene finds more spine colours. */
  const [colourChanges, setColourChanges] = useState(0);

  const { dividers, dividersBy } = shelf;
  const pressings = useMemo(() => toPressings(albums), [albums]);
  const arranged = useMemo(() => arrangeShelf(pressings, { dividers, dividersBy }), [pressings, dividers, dividersBy]);
  const shown = useMemo(() => shownSettings(shelf), [shelf]);
  const find = (id: string | null | undefined) => (id ? pressings.find((pressing) => pressing.id === id) : undefined);
  const playing = find(shelf.playing);
  // The selection may be from before an edit.
  const picked = spot === 'shelf' ? find(selection?.album.id) : undefined;
  const held = find(inHand?.id);
  const editing = find(editingId);

  // Its slot stays empty while it's on the player, unless its sleeve isn't shown there.
  const away = playing && shelf.sleeve !== 'off' ? arranged.albums.indexOf(playing) : -1;
  const tabs = useMemo(() => tabStops(arranged.dividers, arranged.albums.length, away), [arranged, away]);
  const browse = dividers ? shelf.browse : 'spines';
  const spineColours = useMemo(
    () =>
      browse === 'spines' && sceneRef.current
        ? arranged.albums.filter((_, index) => index !== away).map((album) => sceneRef.current!.colours(album).main)
        : [],
    [browse, arranged, away, colourChanges],
  );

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
        },
        onMove: setSpot,
        onPickUp: ({ id }) => setInHand({ id, phase: 'open' }),
        onPlay: ({ id }) => latest.current.change({ playing: id }),
        onEdit: ({ id }) => setEditingId(id),
        onSwap(place, current) {
          const names = Object.keys(ORNAMENTS);
          const next = names[(names.indexOf(current) + 1) % names.length];
          latest.current.change({ picks: { ...latest.current.picks, [place]: next } });
        },
        onColours: () => setColourChanges((count) => count + 1),
      },
    );
    sceneRef.current = scene;
    setColourChanges((count) => count + 1);
    return () => {
      sceneRef.current = null;
      scene.destroy();
    };
  }, []);

  const heldId = inHand?.id;
  const isInside = inHand !== undefined && inHand.phase !== 'returning';
  useEffect(() => {
    sceneRef.current?.update({ ...arranged, settings: shown, isEditing: isCustomising, heldId, isInside, startAt: lastRecordId });
  }, [arranged, shown, isCustomising, heldId, isInside]);

  useEffect(() => {
    if (isCustomising) sceneRef.current?.show('bookcase');
  }, [isCustomising]);

  useEffect(() => {
    const added = highlight && pressings.find(({ id, records }) => id === highlight || records.some((record) => record.id === highlight));
    if (added) sceneRef.current?.goTo(added.id);
  }, [highlight, pressings]);

  /** An open sleeve is folded up and put back first. */
  const move = (then: () => void) => {
    if (!inHand) {
      then();
      return;
    }
    afterClosing.current = then;
    if (inHand.phase === 'open') setInHand({ id: inHand.id, phase: 'folding' });
  };
  const closeSleeve = () => move(() => {});
  /** Brings the stage back into view when it was used from further down. */
  const showStage = () => {
    if ((stageRef.current?.getBoundingClientRect().top ?? 0) < 0) frameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const goToPlace = (place: number) => move(() => sceneRef.current?.scrub(place));

  const navigation = { tabs, place: picked ? selection?.place : undefined, onGo: goToPlace };

  return (
    <>
      <div
        ref={frameRef}
        className={`-mx-4 scroll-mt-4 overflow-hidden bg-vinyl-850 md:mx-0 md:rounded-3xl md:border md:border-white/5 ${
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
            inert={held !== undefined}
          >
            <div ref={trackRef} className="relative h-full" />
          </div>
          {!held && (
            // Out of the way of whichever sleeve is showing on a phone.
            <div className={`absolute right-2 top-2 flex gap-2 md:right-3 md:top-3 md:flex-row ${spot === 'shelf' ? 'flex-col' : ''}`}>
              <StageButton
                label={spot === 'bookcase' ? 'Go to a shelf' : 'See the whole bookcase'}
                icon={spot === 'bookcase' ? <Icons.ZoomIn /> : <Icons.ZoomOut />}
                onClick={() => sceneRef.current?.show(spot === 'bookcase' ? 'shelf' : 'bookcase')}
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
          )}
          {held && inHand && stageRef.current && (
            <Gatefold
              key={held.id}
              pressing={held}
              stage={stageRef.current}
              usualHeight={() => sceneRef.current?.usualHeight() ?? 0}
              phase={inHand.phase}
              isPlaying={held.id === playing?.id}
              sleeveOnScreen={() => sceneRef.current?.sleeveOnScreen(held.id)}
              onClose={closeSleeve}
              onFolded={() => setInHand({ id: held.id, phase: 'returning' })}
              onReturned={() => {
                setInHand(undefined);
                afterClosing.current?.();
                afterClosing.current = undefined;
              }}
            />
          )}
        </div>

        {!isCustomising && (
          <>
            {browse === 'tabs' ? (
              <DividerTabs {...navigation} />
            ) : (
              <SpineStrip {...navigation} colours={spineColours} current={picked && `${picked.title} by ${picked.artist}`} />
            )}
            <div className="px-4 pb-3 pt-4">
              <ShelfPanel
                playing={playing}
                picked={picked}
                held={held}
                onBrowse={() => sceneRef.current?.show('shelf')}
                onBackToPlayer={() => sceneRef.current?.rest()}
                onPlay={({ id }) => move(() => change({ playing: id }))}
                onPutBack={() => move(() => change({ playing: null }))}
                onLookInside={({ id }) => {
                  setInHand({ id, phase: 'open' });
                  showStage();
                }}
                onCloseSleeve={closeSleeve}
                onEdit={({ id }) => move(() => setEditingId(id))}
              />
              <div className="mt-3 flex flex-wrap items-center gap-y-1 border-t border-white/5 pt-2 md:gap-2">
                <ShelfToggle label="Dividers" isOn={shelf.dividers} onChange={(isOn) => change({ dividers: isOn })} />
                <ShelfToggle label="Decorations" isOn={shelf.decorations} onChange={(decorations) => change({ decorations })} />
                <div role="group" aria-label="Browse with" className="ml-auto flex rounded-full bg-white/5 p-1">
                  {([['tabs', 'Tabs'], ['spines', 'Spines']] as const).map(([way, name]) => (
                    <button
                      key={way}
                      type="button"
                      aria-pressed={browse === way}
                      onClick={() => change(way === 'tabs' ? { browse: way, dividers: true } : { browse: way })}
                      className={`min-h-9 rounded-full px-3 text-xs font-semibold transition-colors md:text-sm ${
                        browse === way ? 'bg-white/15 text-white' : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {editing && <RecordEditor key={editing.id} pressing={editing} onClose={() => setEditingId(undefined)} />}
      </div>
      {!isCustomising &&
        selection &&
        children({
          label: shelfLabel(arranged.dividers, selection.shelf.start, selection.shelf.end),
          pressings: arranged.albums.slice(selection.shelf.start, selection.shelf.end),
          selectedId: picked?.id,
          goTo: (id) => {
            showStage();
            move(() => sceneRef.current?.goTo(id));
          },
        })}
    </>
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
