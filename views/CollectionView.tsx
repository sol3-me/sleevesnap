import { getRouteApi, Link } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlbumCard } from '../components/AlbumCard';
import { Icons } from '../components/Icons';
import { RecordShelf } from '../components/shelf/RecordShelf';
import { useCollectionQuery } from '../hooks/useCollection';
import { useIsMobileLayout } from '../hooks/useIsMobileLayout';
import { useSettingsQuery, useUpdateSettingsMutation } from '../hooks/useSettings';
import {
  ALBUM_GROUPINGS,
  ALBUM_SORTS,
  arrangeAlbums,
  findAlbum,
  toAlbums,
  type AlbumGrouping,
  type AlbumSort,
} from '../lib/albums';
import { collectionGridFor } from '../lib/collectionGrid';

const routeApi = getRouteApi('/');

// Pixels aren't a mental model users reach for, so size is a discrete S/M/L
// choice (ux-improvement-plan.md §3.7). The label is what's persisted
// server-side; lib/collectionGrid.ts decides what it means per layout.
const CARD_SIZES = ['S', 'M', 'L'] as const;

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
  const { highlight, customise: isCustomising = false } = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const { data: collection } = useCollectionQuery();
  const isMobileLayout = useIsMobileLayout();
  const { data: settings } = useSettingsQuery();
  const updateSettingsMutation = useUpdateSettingsMutation();
  const grid = collectionGridFor(settings.cardSize, isMobileLayout);
  const [sort, setSort] = useRememberedChoice<AlbumSort>('collection-sort', ALBUM_SORTS, 'added');
  const [grouping, setGrouping] = useRememberedChoice<AlbumGrouping>('collection-grouping', ALBUM_GROUPINGS, 'none');

  const albums = useMemo(() => toAlbums(collection), [collection]);
  const sections = useMemo(() => arrangeAlbums(albums, grouping, sort), [albums, grouping, sort]);
  const shelfAlbums = useMemo(() => arrangeAlbums(albums, 'none', sort)[0]?.albums ?? [], [albums, sort]);
  const highlightedAlbum = highlight ? findAlbum(albums, highlight) : undefined;
  const highlightedCardRef = useRef<HTMLDivElement>(null);

  // Scroll a just-saved album into view and briefly highlight it, then clear
  // the `highlight` search param so a refresh or share of the URL doesn't
  // keep re-triggering the animation.
  useEffect(() => {
    if (!highlight) return;

    highlightedCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const timeout = setTimeout(() => {
      void navigate({ search: {}, replace: true });
    }, 2500);
    return () => clearTimeout(timeout);
  }, [highlight, navigate]);

  return (
    <div className="p-4 md:p-8 pb-28 md:pb-24">
      {/* Desktop-only quick-add FAB — mobile covers this with the bottom
          nav's raised scan button. */}
      {!isCustomising && (
        <Link
          to="/discover"
          className="hidden md:flex fixed bottom-8 right-8 items-center gap-2 bg-gradient-to-br from-vinyl-accent to-red-500 hover:from-vinyl-accent-soft hover:to-red-400 text-white pl-4 pr-5 py-3 rounded-full font-semibold text-sm shadow-lg shadow-vinyl-accent/25 transition-all hover:-translate-y-0.5 z-30"
        >
          <Icons.Plus />
          Add Record
        </Link>
      )}

      <RecordShelf
        albums={shelfAlbums}
        isCustomising={isCustomising}
        onCustomise={(customise) => void navigate({ search: customise ? { customise } : {} })}
        heading={
          <div className="md:flex md:items-baseline md:gap-3">
            <h2 className="text-2xl font-bold leading-tight tracking-tight text-white md:text-3xl">Collection</h2>
            <p className="text-xs font-medium text-gray-400 md:text-sm">
              {albums.length} {albums.length === 1 ? 'album' : 'albums'}
            </p>
          </div>
        }
      />

      {isCustomising ? null : albums.length === 0 ? (
        <div className="flex flex-col items-center text-center py-20 px-6 bg-vinyl-900/60 rounded-3xl border border-dashed border-white/10">
          <div className="text-gray-600 mb-4 animate-spin-slow">
            <Icons.Disc />
          </div>
          <p className="text-lg font-semibold text-white mb-1">No records yet</p>
          <p className="text-sm text-gray-500 mb-6 max-w-60">
            Scan a sleeve with your camera or search the catalog to start your collection.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              to="/discover"
              className="inline-flex items-center gap-2 bg-gradient-to-br from-vinyl-accent to-red-500 hover:from-vinyl-accent-soft hover:to-red-400 text-white px-5 py-2.5 rounded-full font-semibold text-sm transition-colors"
            >
              <Icons.Plus /> Search the catalog
            </Link>
            <Link
              to="/scan"
              className="inline-flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 px-5 py-2.5 rounded-full font-semibold text-sm transition-colors"
            >
              Scan a sleeve
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap gap-2">
            <ChoiceMenu label="Sort" options={ALBUM_SORTS} value={sort} onChange={setSort} />
            <ChoiceMenu label="Group" options={ALBUM_GROUPINGS} value={grouping} onChange={setGrouping} />
            <div
              role="group"
              aria-label="Collection card size"
              className="flex items-center gap-1 px-1.5 py-1 rounded-full border border-white/10 bg-white/5"
            >
              {CARD_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => updateSettingsMutation.mutate({ cardSize: size })}
                  aria-pressed={settings.cardSize === size}
                  className={`w-7 h-7 rounded-full text-xs font-semibold transition-colors ${
                    settings.cardSize === size
                      ? 'bg-vinyl-accent/20 text-vinyl-accent'
                      : 'text-gray-500 hover:text-gray-300'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          {sections.map((section) => (
            <section key={section.heading} className="mb-8">
              {section.heading && (
                <h3 className="mb-3 flex items-baseline gap-2 text-lg font-semibold text-white">
                  {section.heading}
                  <span className="text-xs font-medium text-gray-500">{section.albums.length}</span>
                </h3>
              )}
              <div
                className={`grid md:gap-5 ${grid.density === 'full' ? 'gap-3' : 'gap-2'}`}
                style={{ gridTemplateColumns: grid.gridTemplateColumns }}
              >
                {section.albums.map((album) => (
                  <div
                    key={album.id}
                    ref={album === highlightedAlbum ? highlightedCardRef : undefined}
                    className={
                      album === highlightedAlbum
                        ? 'rounded-2xl ring-2 ring-vinyl-accent ring-offset-4 ring-offset-vinyl-950 transition-shadow'
                        : undefined
                    }
                  >
                    <AlbumCard album={album} density={grid.density} />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </>
      )}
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
    <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1.5 pl-3.5 pr-2 md:flex-none text-xs font-medium text-gray-500">
      {label}
      <select
        value={value}
        onChange={(event: { target: { value: string } }) => onChange(event.target.value as Choice)}
        className="min-w-0 flex-1 truncate bg-transparent text-sm text-gray-200 focus:outline-none [&>option]:bg-vinyl-900"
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
