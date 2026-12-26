import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AddSheet } from '../components/add/AddSheet';
import { AddTile } from '../components/add/AddTile';
import { CollectionHeading } from '../components/add/CollectionHeading';
import { MoreByStrip } from '../components/add/MoreByStrip';
import { AlbumCard } from '../components/AlbumCard';
import { GapsView } from '../components/gaps/GapsView';
import { CoverSizeButtons } from '../components/CoverSizeButtons';
import { Icons } from '../components/Icons';
import { Segmented } from '../components/Segmented';
import { RecordShelf, type ShelfInView } from '../components/shelf/RecordShelf';
import { useCollectionQuery } from '../hooks/useCollection';
import { useIsMobileLayout } from '../hooks/useIsMobileLayout';
import { useShelfSettings } from '../hooks/useShelfSettings';
import { useSettingsQuery, useUpdateSettingsMutation } from '../hooks/useSettings';
import {
  ALBUM_GROUPINGS,
  ALBUM_SORTS,
  NATURAL_DIRECTION,
  findAlbum,
  groupAlbums,
  sortAlbums,
  toAlbums,
  type Album,
  type AlbumOrder,
  type AlbumSort,
  type SortDirection,
} from '../lib/albums';
import { collectionGridFor, COVERS_SHOWN, COVERS_SHOWN_AT_FIRST, type CardDensity } from '../lib/collectionGrid';
import { groupingOf, groupingSettings } from '../lib/shelf/arrange';
import { DEFAULT_SHELF_SETTINGS } from '../lib/shelf/settings';

const routeApi = getRouteApi('/');

const GRID_GAP: Record<CardDensity, string> = {
  cover: 'gap-1 md:gap-2',
  small: 'gap-2 md:gap-5',
  compact: 'gap-2 md:gap-5',
  full: 'gap-3 md:gap-5',
};

const DIRECTIONS = { asc: 'Ascending', desc: 'Descending' } as const;

/** A choice remembered on this device. */
function useRememberedChoice<Choice extends string>(key: string, options: Record<Choice, string>, fallback: Choice) {
  const [choice, setChoice] = useState<Choice>(() => {
    const stored = window.localStorage.getItem(key);
    return stored !== null && Object.hasOwn(options, stored) ? (stored as Choice) : fallback;
  });
  const choose = (next: Choice) => {
    setChoice(next);
    window.localStorage.setItem(key, next);
  };
  return [choice, choose] as const;
}

export function CollectionView() {
  const { highlight, customise: isCustomising = false, browsing: isBrowsing = false, gaps: isShowingGaps = false } = routeApi.useSearch();
  const router = useRouter();
  const navigate = routeApi.useNavigate();
  const { data: collection } = useCollectionQuery();
  const isMobileLayout = useIsMobileLayout();
  const { data: settings } = useSettingsQuery();
  const updateSettingsMutation = useUpdateSettingsMutation();
  const grid = collectionGridFor(settings.cardSize, isMobileLayout);
  const [sort, setSort] = useRememberedChoice<AlbumSort>('collection-sort', ALBUM_SORTS, 'artist');
  const [direction, setDirection] = useRememberedChoice<SortDirection>('collection-direction', DIRECTIONS, NATURAL_DIRECTION[sort]);
  const order = useMemo<AlbumOrder>(() => ({ sort, direction }), [sort, direction]);
  const sortBy = (next: AlbumSort) => {
    setSort(next);
    setDirection(NATURAL_DIRECTION[next]);
  };
  const shelfSettings = useShelfSettings();
  // The covers are grouped by whatever divides the shelf.
  const grouping = groupingOf(shelfSettings.shelf ?? DEFAULT_SHELF_SETTINGS);

  const albums = useMemo(() => toAlbums(collection), [collection]);
  const sorted = useMemo(() => sortAlbums(albums, order), [albums, order]);
  const sections = useMemo(() => groupAlbums(sorted, grouping, order), [sorted, grouping, order]);
  const playingId = shelfSettings.shelf?.playing;
  const playingAlbum = playingId ? findAlbum(albums, playingId) : undefined;
  const [coversShown, setCoversShown] = useRememberedChoice('collection-covers', COVERS_SHOWN, COVERS_SHOWN_AT_FIRST);
  const [isAdding, setIsAdding] = useState(false);
  const highlightedAlbum = highlight ? findAlbum(albums, highlight) : undefined;
  const highlightedCardRef = useRef<HTMLDivElement>(null);

  // The shelf pulls a just-saved album out. If it's hidden, scroll to the cover.
  // Then clear the `highlight` search param so a refresh or share of the URL
  // doesn't keep re-triggering it.
  useEffect(() => {
    if (!highlight) return;

    highlightedCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const timeout = setTimeout(() => {
      void navigate({ search: {}, replace: true });
    }, 2500);
    return () => clearTimeout(timeout);
  }, [highlight, navigate]);

  /** Adds a page for a record that's out of the shelf, or leaves it. */
  const browse = async (isStarting: boolean) => {
    if (!isStarting) {
      if (router.history.canGoBack()) router.history.back();
      // Opened from a link, so there's no page before this one.
      else void navigate({ search: {}, replace: true });
      return;
    }
    // Going back to a highlighted record would only pull it out again.
    if (highlight) await navigate({ search: {}, replace: true });
    void navigate({ search: { browsing: true } });
  };

  const coversRef = useRef<HTMLDivElement>(null);
  const showGaps = (gaps: boolean) => {
    void navigate({ search: gaps ? { gaps } : {}, replace: true, resetScroll: false });
    // The page changes length, so go back to where the covers start if that's out of sight.
    const top = coversRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) coversRef.current?.scrollIntoView();
  };

  const cards = (contents: any) => (
    <div className={`grid ${GRID_GAP[grid.density]}`} style={{ gridTemplateColumns: grid.gridTemplateColumns }}>
      {contents}
    </div>
  );

  /** The covers of the shelf you're at, or the whole collection. */
  const covers = (shelf: ShelfInView | null) => {
    if (albums.length === 0) return <EmptyCollection />;
    const isLit = (album: Album) =>
      album === highlightedAlbum || (shelf?.selectedId !== undefined && album.records.some(({ id }) => id === shelf.selectedId));
    const allAndGaps = { all: `${COVERS_SHOWN.all} ${albums.length}`, gaps: 'Gaps' };
    const canPickShelf = shelf !== null && !shelf.isAFew;
    const isAll = !shelf || (coversShown === 'all' && !shelf.isAFew);
    const addTile = <AddTile density={grid.density} onAdd={() => setIsAdding(true)} />;
    const card = (album: Album) => {
      // The pressing on this shelf, for albums owned more than once.
      const pressing = shelf?.pressings.find(({ id }) => album.records.some((record) => record.id === id)) ?? album.cover;
      return (
        <div
          key={album.id}
          ref={album === highlightedAlbum && !shelf ? highlightedCardRef : undefined}
          className={
            isLit(album)
              ? `ring-2 ring-vinyl-accent ring-offset-vinyl-950 transition-shadow ${grid.density === 'cover' ? 'rounded-md ring-offset-2' : 'rounded-2xl ring-offset-4'}`
              : undefined
          }
        >
          <AlbumCard
            album={album}
            density={grid.density}
            isPlaying={album === playingAlbum}
            onShowOnShelf={shelf ? () => shelf.goTo(pressing.id) : undefined}
          />
        </div>
      );
    };
    return (
      <>
        <div ref={coversRef} className="mb-4 mt-6 flex scroll-mt-4 flex-wrap items-center gap-x-3 gap-y-2">
          <h3 className="mr-auto min-w-0 truncate text-lg font-semibold text-white max-md:text-base">
            {isShowingGaps ? 'Gaps' : isAll ? 'All your records' : shelf.label ? `On this shelf: ${shelf.label}` : 'On this shelf'}
          </h3>
          <Segmented
            label="Covers to show"
            options={canPickShelf ? { shelf: isMobileLayout ? 'Shelf' : COVERS_SHOWN.shelf, ...allAndGaps } : allAndGaps}
            value={isShowingGaps ? 'gaps' : isAll || !canPickShelf ? 'all' : 'shelf'}
            onChange={(next: keyof typeof COVERS_SHOWN | 'gaps') => {
              if ((next === 'gaps') !== isShowingGaps) showGaps(next === 'gaps');
              if (next !== 'gaps' && canPickShelf) setCoversShown(next);
            }}
          />
          <div className="flex w-full items-center gap-2 md:w-auto">
            {isShowingGaps ? (
              <p className="min-w-0 flex-1 text-sm text-gray-400 md:mr-2">Faded albums are missing. Tap one to add it.</p>
            ) : (
              <>
                <ChoiceMenu label="Sort" options={ALBUM_SORTS} value={sort} onChange={sortBy} />
                <DirectionButton direction={direction} onChange={setDirection} />
                <ChoiceMenu label="Group" options={ALBUM_GROUPINGS} value={grouping} onChange={(next) => shelfSettings.change(groupingSettings(next))} />
              </>
            )}
            <CoverSizeButtons size={settings.cardSize} onChange={(cardSize) => updateSettingsMutation.mutate({ cardSize })} />
          </div>
        </div>
        {isShowingGaps ? (
          <GapsView
            collection={collection}
            albums={albums}
            drawCard={card}
            density={grid.density}
            gridClassName={GRID_GAP[grid.density]}
            gridTemplateColumns={grid.gridTemplateColumns}
            onHide={() => showGaps(false)}
          />
        ) : isAll ? (
          <>
            {sections.map((section, i) => (
              <section key={section.heading} className="mb-8">
                {section.heading && (
                  <h3 className="mb-3 flex items-baseline gap-2 text-lg font-semibold text-white">
                    {section.heading}
                    <span className="text-xs font-medium text-gray-500">{section.albums.length}</span>
                  </h3>
                )}
                {cards(
                  <>
                    {section.albums.map(card)}
                    {i === sections.length - 1 && addTile}
                  </>,
                )}
              </section>
            ))}
          </>
        ) : (
          // Two pressings of an album can stand side by side, but it only has one cover here.
          cards(
            <>
              {[...new Set(shelf.pressings.flatMap(({ id }) => findAlbum(albums, id) ?? []))].map(card)}
              {shelf.isAFew && addTile}
            </>,
          )
        )}
      </>
    );
  };

  return (
    <div className="page p-4 md:p-8">
      <RecordShelf
        settings={shelfSettings}
        albums={sorted}
        order={order}
        isCustomising={isCustomising}
        onCustomise={(customise) => void navigate({ search: customise ? { customise } : {} })}
        isBrowsing={isBrowsing}
        onBrowse={(isStarting) => void browse(isStarting)}
        heading={<CollectionHeading albumCount={albums.length} onAdd={() => setIsAdding(true)} />}
        notice={<MoreByStrip />}
        highlight={highlightedAlbum && highlight}
      >
        {covers}
      </RecordShelf>
      {isAdding && <AddSheet onClose={() => setIsAdding(false)} />}
    </div>
  );
}

function DirectionButton({ direction, onChange }: { direction: SortDirection; onChange: (direction: SortDirection) => void }) {
  const isUp = direction === 'asc';
  return (
    <button
      type="button"
      onClick={() => onChange(isUp ? 'desc' : 'asc')}
      aria-label={`${DIRECTIONS[direction]}. Turn the order around`}
      title={DIRECTIONS[direction]}
      className="btn-icon bg-white/5 text-white"
    >
      {isUp ? <Icons.SortUp /> : <Icons.SortDown />}
    </button>
  );
}

function EmptyCollection() {
  return (
    <div className="flex flex-col items-center text-center py-20 px-6 bg-vinyl-900/60 rounded-3xl border border-dashed border-white/10">
      <div className="text-gray-600 mb-4">
        <Icons.Disc />
      </div>
      <p className="text-lg font-semibold text-white mb-1">No records yet</p>
      <p className="text-sm text-gray-500 mb-6 max-w-60">
        Scan a sleeve with your camera or search the catalog to start your collection.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link
          to="/discover"
          className="btn btn-main"
        >
          <Icons.Plus /> Search the catalog
        </Link>
        <Link
          to="/scan"
          className="btn btn-quiet"
        >
          Scan a sleeve
        </Link>
      </div>
    </div>
  );
}

function ChoiceMenu<Choice extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<Choice, string>;
  value: Choice;
  onChange: (choice: Choice) => void;
}) {
  return (
    <label className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-full bg-white/5 pl-3 pr-1 text-[10px] font-medium text-gray-400 md:flex-none md:flex-row md:items-center md:gap-2 md:pl-4 md:pr-2 md:text-xs">
      {label}
      <select
        value={value}
        onChange={(event: { target: { value: string } }) => onChange(event.target.value as Choice)}
        className="min-w-0 truncate bg-transparent text-xs font-semibold text-white focus:outline-none md:text-sm [&>option]:bg-vinyl-900"
      >
        {(Object.entries(options) as Array<[Choice, string]>).map(([choice, name]) => (
          <option key={choice} value={choice}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
