import { useEffect, useMemo, useRef, useState } from 'react';
import { useIsMobileLayout } from '../../hooks/useIsMobileLayout';
import type { useShelfSettings } from '../../hooks/useShelfSettings';
import type { Album, AlbumOrder } from '../../lib/albums';
import { arrangeShelf, shelfLabel, tabStops } from '../../lib/shelf/arrange';
import { ORNAMENTS } from '../../lib/shelf/artwork';
import { toPressings } from '../../lib/shelf/pressings';
import { createShelfScene, type ShelfScene, type ShelfSelection, type ShelfSpot } from '../../lib/shelf/scene';
import { shownSettings, type ShelfSettings } from '../../lib/shelf/settings';
import { followBack, STEP_BACK_AFTER_SECONDS, whenIdle } from '../../lib/shelf/stepBack';
import { zoomFrom } from '../../lib/shelf/zoom';
import { Icons } from '../Icons';
import { Gatefold, type SleevePhase } from './Gatefold';
import { RecordEditor } from './RecordEditor';
import { PlayingBar } from './PlayingBar';
import { ShelfCustomise } from './ShelfCustomise';
import { ShelfMenu } from './ShelfMenu';
import { DividerTabs, SpineStrip } from './ShelfNavigation';
import { ShelfPanel } from './ShelfPanel';

const STAGE_CONTROL =
  'flex h-11 items-center justify-center rounded-full border border-white/25 bg-vinyl-950/80 text-white shadow-lg shadow-black/40 backdrop-blur-sm transition-colors hover:bg-vinyl-950';
const STAGE_BUTTON = `${STAGE_CONTROL} w-11`;

/** With fewer records than this they're all in easy reach, so ways to narrow them down only get in the way. */
const A_FEW = 8;

/** Coming back from an album's page puts you where you left off. */
let lastRecordId: string | undefined;

/** What the covers below need to follow the shelf. */
export interface ShelfInView {
  /** For example "J to U", or empty without dividers. */
  label: string;
  /** The pressings on the shelf you're at. */
  pressings: Album[];
  /** There are only a few records altogether. */
  isAFew: boolean;
  /** The one that's out. */
  selectedId?: string;
  /** Pulls a record out of the shelf. */
  goTo: (recordId: string) => void;
}

interface RecordShelfProps {
  settings: ReturnType<typeof useShelfSettings>;
  /** The order the shelf follows when it has no dividers. */
  albums: Album[];
  /** How they're sorted. */
  order: AlbumOrder;
  heading: any;
  /** Something to say between the heading and the shelf. */
  notice?: any;
  /** Customising takes over the whole page. */
  isCustomising: boolean;
  onCustomise: (isCustomising: boolean) => void;
  /** The address says a record is out of the shelf. */
  isBrowsing: boolean;
  /** A record came out of the shelf, or went back. */
  onBrowse: (isBrowsing: boolean) => void;
  /** A record to pull out, such as one that was just added. */
  highlight?: string;
  /** The covers. They get nothing to follow while the shelf is hidden. */
  children: (shelf: ShelfInView | null) => any;
}

/** The collection as a bookcase to flick through, with the covers of whichever shelf you're at below. */
export function RecordShelf({ settings, albums, order, heading, notice, isCustomising, onCustomise, isBrowsing, onBrowse, highlight, children }: RecordShelfProps) {
  const { shelf, isLoading, change } = settings;
  const isEmpty = albums.length === 0;

  const header = (
    <div className="mb-3 flex items-center gap-2">
      <div className="min-w-0 flex-1">{heading}</div>
      {shelf && !shelf.show && !isEmpty && (
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => change({ show: true })}
        >
          Show shelf
        </button>
      )}
    </div>
  );

  // Always in a section, so that the heading and notice, and a search open in them, aren't rebuilt when the shelf appears.
  if (isLoading && !isEmpty) {
    return (
      <section>
        {header}
        {notice}
        <div className="-mx-4 mb-8 h-[60vh] animate-pulse bg-white/5 md:mx-0 md:rounded-3xl" />
      </section>
    );
  }
  if (!shelf?.show || isEmpty) {
    return (
      <section>
        {header}
        {notice}
        {children(null)}
      </section>
    );
  }
  return (
    <section aria-label="Record shelf">
      {isCustomising ? (
        <div className="mb-3 flex items-center gap-2">
          <h2 className="min-w-0 flex-1 text-2xl font-bold leading-tight tracking-tight text-white md:text-3xl">Customise your shelf</h2>
          <button
            type="button"
            className="btn btn-main"
            onClick={() => onCustomise(false)}
          >
            Done
          </button>
        </div>
      ) : (
        header
      )}
      {!isCustomising && notice}
      <Shelf
        albums={albums}
        order={order}
        shelf={shelf}
        change={change}
        isCustomising={isCustomising}
        onCustomise={onCustomise}
        isBrowsing={isBrowsing}
        onBrowse={onBrowse}
        highlight={highlight}
      >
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

interface ShelfProps
  extends Pick<RecordShelfProps, 'albums' | 'order' | 'isCustomising' | 'onCustomise' | 'isBrowsing' | 'onBrowse' | 'highlight' | 'children'> {
  shelf: ShelfSettings;
  change: (update: Partial<ShelfSettings>) => void;
}

function Shelf({ albums, order, shelf, change, isCustomising, onCustomise, isBrowsing, onBrowse, highlight, children }: ShelfProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ShelfScene | null>(null);
  const [selection, setSelection] = useState<ShelfSelection | null>(null);
  const [spot, setSpot] = useState<ShelfSpot>(isBrowsing ? 'shelf' : 'player');
  /** Where the scene is right now, which can be ahead of what's rendered. */
  const spotNow = useRef(spot);
  const [inHand, setInHand] = useState<{ id: string; phase: SleevePhase }>();
  const afterClosing = useRef<(() => void) | undefined>(undefined);
  const [editingId, setEditingId] = useState<string>();
  /** Goes up when the scene finds more spine colours. */
  const [colourChanges, setColourChanges] = useState(0);

  const isPhone = useIsMobileLayout();
  const { dividers, dividersBy } = shelf;
  const pressings = useMemo(() => toPressings(albums), [albums]);
  const arranged = useMemo(
    () => arrangeShelf(pressings, { dividers, dividersBy }, order),
    [pressings, dividers, dividersBy, order],
  );
  const shown = useMemo(() => shownSettings(shelf), [shelf]);
  const find = (id: string | null | undefined) => (id ? pressings.find((pressing) => pressing.id === id) : undefined);
  const playing = find(shelf.playing);
  // The selection may be from before an edit.
  const picked = spot === 'shelf' ? find(selection?.album.id) : undefined;
  const held = find(inHand?.id);
  const editing = find(editingId);
  /** The one to say more about under the shelf. What's playing has the bar above it. */
  const out = [held, picked].find((album) => album && album !== playing);

  // Its slot stays empty while it's on the player, unless its sleeve isn't shown there.
  const away = playing && shelf.sleeve !== 'off' ? arranged.albums.indexOf(playing) : -1;
  const tabs = useMemo(() => tabStops(arranged.dividers, arranged.albums.length, away), [arranged, away]);
  const isAFew = arranged.albums.length < A_FEW;
  const browse = dividers ? shelf.browse : 'spines';
  const onShelf = useMemo(() => arranged.albums.filter((_, index) => index !== away), [arranged, away]);
  const spineColours = useMemo(
    () =>
      browse === 'spines' && sceneRef.current
        ? onShelf.map((album) => sceneRef.current!.colours(album).main)
        : [],
    [browse, onShelf, colourChanges],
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
        onMove(next) {
          spotNow.current = next;
          setSpot(next);
        },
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

  // Coming back to a record that was out, such as from its album's page.
  useEffect(() => {
    if (isBrowsing) sceneRef.current?.show('shelf');
  }, []);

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
  const edit = (id: string) => move(() => setEditingId(id));
  /** Goes to the top of the page. The frame's scroll margin takes in the heading above it. */
  const showStage = () => frameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const lookInside = (id: string) =>
    move(() => {
      setInHand({ id, phase: 'open' });
      showStage();
    });
  const browseShelf = () => move(() => sceneRef.current?.show('shelf'));
  /** Puts the record back and shows the whole bookcase. */
  const stepBack = () => {
    setEditingId(undefined);
    // The button that has the focus is about to go.
    const focused = document.activeElement;
    if (focused instanceof HTMLButtonElement && frameRef.current?.contains(focused)) scrollerRef.current?.focus({ preventScroll: true });
    move(() => sceneRef.current?.show('bookcase'));
  };

  const wasBrowsing = useRef(isBrowsing);
  const hasAsked = useRef(false);
  useEffect(() => {
    const hasUrlChanged = wasBrowsing.current !== isBrowsing;
    wasBrowsing.current = isBrowsing;
    if (hasUrlChanged) hasAsked.current = false;
    // Customising has a page of its own.
    if (isCustomising) return;
    const isOut = spotNow.current === 'shelf';
    const step = followBack({ isOut, isInUrl: isBrowsing, hasUrlChanged, hasAsked: hasAsked.current });
    if (step === 'pullOut') sceneRef.current?.show('shelf');
    else if (step === 'stepBack') stepBack();
    else if (step) {
      hasAsked.current = true;
      onBrowse(isOut);
    }
  }, [spot, isBrowsing, isCustomising]);

  // Reading a sleeve or editing takes as long as it takes.
  const canIdle = spot === 'shelf' && !inHand && !editingId && !isCustomising;
  useEffect(() => {
    if (canIdle) return whenIdle(window, STEP_BACK_AFTER_SECONDS, stepBack);
  }, [canIdle]);

  const goToPlace = (place: number) => move(() => sceneRef.current?.scrub(place));

  const isSliderHeld = useRef(false);
  const navigation = {
    tabs,
    place: picked ? selection?.place : undefined,
    onGo: goToPlace,
    onHold(isHeld: boolean) {
      isSliderHeld.current = isHeld;
    },
  };

  return (
    <>
      <div
        ref={frameRef}
        className={`-mx-4 scroll-mt-40 overflow-hidden bg-vinyl-850 md:mx-0 md:rounded-3xl md:border md:border-white/5 ${
          isCustomising ? 'sticky top-0 z-10 shadow-xl shadow-black/60' : ''
        }`}
      >
        {!isCustomising && (
          <PlayingBar
            playing={playing}
            isOpen={playing !== undefined && playing === held}
            onBrowse={browseShelf}
            onPutBack={() => move(() => change({ playing: null }))}
            onSleeve={({ id }) => (id === inHand?.id ? closeSleeve() : lookInside(id))}
            onEdit={({ id }) => edit(id)}
          />
        )}
        <div ref={stageRef} className="relative overflow-hidden" style={{ backgroundColor: shown.wall, height: '40vh' }}>
          <canvas ref={canvasRef} className="absolute inset-x-0 top-0 block w-full" />
          <div
            ref={scrollerRef}
            tabIndex={0}
            role="group"
            aria-label="Your records. Use the arrow keys, and press Enter to look inside one."
            className="absolute inset-0 touch-pan-y touch-pinch-zoom select-none overflow-hidden focus-visible:-outline-offset-4"
            style={{ scrollSnapType: 'x mandatory' }}
            inert={held !== undefined}
          >
            <div ref={trackRef} className="relative h-full" />
          </div>
          {!held && spot === 'shelf' && (
            <button
              type="button"
              aria-label="Back to the whole shelf"
              title="Back to the whole shelf"
              className={`absolute left-2 top-2 gap-1.5 pl-3 pr-4 text-sm font-semibold md:left-3 md:top-3 ${STAGE_CONTROL}`}
              onClick={stepBack}
            >
              <Icons.ArrowLeft /> Back
            </button>
          )}
          {!held && (
            <div className="absolute right-2 top-2 flex gap-2 md:right-3 md:top-3">
              {!isCustomising && !isPhone && (
                <>
                  <StageToggle label="Dividers" icon={<Icons.Divider />} isOn={shelf.dividers} onChange={(isOn) => change({ dividers: isOn })} />
                  <StageToggle
                    label="Decorations"
                    icon={<Icons.Plant />}
                    isOn={shelf.decorations}
                    onChange={(decorations) => change({ decorations })}
                  />
                </>
              )}
              {/* With a record out, Back does this. */}
              {spot !== 'shelf' && (
                <StageButton
                  label={zoomFrom(spot).label}
                  icon={zoomFrom(spot).isIn ? <Icons.ZoomIn /> : <Icons.ZoomOut />}
                  onClick={() => sceneRef.current?.show(zoomFrom(spot).to)}
                />
              )}
              {!isCustomising && !isPhone && (
                <>
                  <StageButton label="Customise your shelf" icon={<Icons.Pencil />} onClick={() => onCustomise(true)} />
                  <StageButton
                    label={shelf.expanded ? 'Make the shelf smaller' : 'Make the shelf bigger'}
                    icon={shelf.expanded ? <Icons.Contract /> : <Icons.Expand />}
                    onClick={() => change({ expanded: !shelf.expanded })}
                  />
                </>
              )}
              {!isCustomising && isPhone && (
                <ShelfMenu shelf={shelf} change={change} onCustomise={() => onCustomise(true)} className={STAGE_CONTROL} />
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
              isSpinning={shelf.spinning}
              sleeveOnScreen={() => sceneRef.current?.sleeveOnScreen(held.id)}
              onEdit={() => edit(held.id)}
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
            {!isAFew &&
              (browse === 'tabs' ? (
                <DividerTabs {...navigation} />
              ) : (
                <SpineStrip {...navigation} albums={onShelf} colours={spineColours} />
              ))}
            {out && (
              <ShelfPanel
                album={out}
                isOpen={out === held}
                coverOnShelf={(id) => sceneRef.current?.sleeveOnScreen(id)}
                isSliderHeld={() => isSliderHeld.current}
                onPlay={({ id }) => {
                  // The bar that says so is at the top.
                  showStage();
                  move(() => change({ playing: id }));
                }}
                onLookInside={({ id }) => lookInside(id)}
                onCloseSleeve={closeSleeve}
                onEdit={({ id }) => edit(id)}
              />
            )}
            {/* The slider does this when there are more. */}
            {isAFew && !out && playing && arranged.albums.length > 1 && (
              <div className="p-4">
                <button type="button" className="btn btn-main w-full md:w-auto" onClick={browseShelf}>
                  Choose another
                </button>
              </div>
            )}
          </>
        )}

        {editing && <RecordEditor key={editing.id} pressing={editing} onClose={() => setEditingId(undefined)} />}
      </div>
      {!isCustomising &&
        selection &&
        children({
          label: shelfLabel(arranged.dividers, selection.shelf.start, selection.shelf.end),
          pressings: arranged.albums.slice(selection.shelf.start, selection.shelf.end),
          isAFew,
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

/** Something on the shelf that can be hidden. It's struck through while it is. */
function StageToggle({ label, icon, isOn, onChange }: { label: string; icon: any; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      title={`${isOn ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
      className={`relative ${STAGE_BUTTON}`}
      onClick={() => onChange(!isOn)}
    >
      <span className={isOn ? '' : 'opacity-50'}>{icon}</span>
      {!isOn && <span aria-hidden="true" className="absolute h-0.5 w-6 -rotate-45 rounded-full bg-white" />}
    </button>
  );
}
