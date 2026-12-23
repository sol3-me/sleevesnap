import { Link, getRouteApi } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { AlbumTick } from '../components/AlbumTick';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ReleaseGroupResultsList } from '../components/ReleaseGroupResultsList';
import { useCollectionQuery, useRemoveAlbumMutation, useTickAlbumMutation } from '../hooks/useCollection';
import { useRepresentativePreferences } from '../hooks/useRepresentativePreferences';
import { editionsToSave, toggleEdition } from '../lib/albumSelection';
import { isJustTicked, ownedRecords, sectionArtistAlbums, studioProgress } from '../lib/artistAlbums';
import { resolveArtistEntityByName } from '../lib/entityResolvers';
import { getReleaseGroupReleases, searchVinylReleaseGroups } from '../services/vinylService';
import { SearchGroupReleases, SearchRelease, SearchResultGroup, SearchResultPage } from '../types';

const routeApi = getRouteApi('/artists/$artistId');

const DETAIL_FETCH_PAGE_SIZE = 20;
const DEFAULT_DETAIL_TAB: DetailTabKey = 'albums';

type DetailTabKey = 'albums' | 'singles' | 'others';

interface DetailTabConfig {
  key: DetailTabKey;
  label: string;
  includePrimaryTypes?: string[];
  excludePrimaryTypes?: string[];
}

interface DetailTabState {
  initialized: boolean;
  page: SearchResultPage;
}

const DETAIL_TABS: DetailTabConfig[] = [
  { key: 'albums', label: 'Albums', includePrimaryTypes: ['album'] },
  { key: 'singles', label: 'Singles', includePrimaryTypes: ['single', 'ep'] },
  { key: 'others', label: 'Other', excludePrimaryTypes: ['album', 'single', 'ep'] },
];

const TAB_CONFIG_BY_KEY: Record<DetailTabKey, DetailTabConfig> = {
  albums: DETAIL_TABS[0],
  singles: DETAIL_TABS[1],
  others: DETAIL_TABS[2],
};

function createDefaultSearchPage(): SearchResultPage {
  return {
    query: '',
    page: 1,
    pageSize: DETAIL_FETCH_PAGE_SIZE,
    total: 0,
    hasMore: false,
    isTotalExact: false,
    groups: [],
  };
}

function mergeReleaseGroups(existing: SearchResultGroup[], incoming: SearchResultGroup[]): SearchResultGroup[] {
  return Array.from(new Map([...existing, ...incoming].map((group) => [group.releaseGroupId, group])).values());
}

function createInitialTabStates(): Record<DetailTabKey, DetailTabState> {
  return {
    albums: { initialized: false, page: createDefaultSearchPage() },
    singles: { initialized: false, page: createDefaultSearchPage() },
    others: { initialized: false, page: createDefaultSearchPage() },
  };
}

export function ArtistDetailView() {
  const { artistId } = routeApi.useParams();
  const search = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const { data: collection, isFetched: isCollectionLoaded, isError: isCollectionError } = useCollectionQuery();
  const tickAlbum = useTickAlbumMutation();
  const removeAlbum = useRemoveAlbumMutation();
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());
  const [albumToRemove, setAlbumToRemove] = useState<SearchResultGroup | null>(null);
  const representativePreferences = useRepresentativePreferences();

  const artistName = search.name?.trim() || 'Unknown Artist';

  const [activeTab, setActiveTab] = useState<DetailTabKey>(DEFAULT_DETAIL_TAB);
  const [tabStates, setTabStates] = useState<Record<DetailTabKey, DetailTabState>>(createInitialTabStates);
  const [groupReleases, setGroupReleases] = useState<Record<string, SearchGroupReleases>>({});
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [loadingGroupIds, setLoadingGroupIds] = useState<Record<string, true>>({});
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const releasesRef = useRef<Record<string, SearchGroupReleases>>({});
  const loadingRef = useRef<Set<string>>(new Set());
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const loadMoreInFlightRef = useRef(false);
  const initialTabLoadInFlightRef = useRef<Record<DetailTabKey, boolean>>({
    albums: false,
    singles: false,
    others: false,
  });

  const activeTabState = tabStates[activeTab];
  const activeSearchPage = activeTabState.page;

  const fetchTabPage = useCallback(
    async (tabKey: DetailTabKey, page: number, append: boolean) => {
      const tabConfig = TAB_CONFIG_BY_KEY[tabKey];
      const result = await searchVinylReleaseGroups({
        mode: 'indexed',
        intent: {
          artistId,
          artist: artistName,
          discographyBrowse: true,
          primaryTypes: tabConfig.includePrimaryTypes,
          excludePrimaryTypes: tabConfig.excludePrimaryTypes,
        },
        page,
        pageSize: DETAIL_FETCH_PAGE_SIZE,
      });

      setTabStates((prev) => {
        const previousTabPage = prev[tabKey].page;
        return {
          ...prev,
          [tabKey]: {
            initialized: true,
            page: {
              ...result,
              groups: append ? mergeReleaseGroups(previousTabPage.groups, result.groups) : result.groups,
            },
          },
        };
      });
    },
    [artistId, artistName],
  );

  const resetDetailState = useCallback(() => {
    setActiveTab(DEFAULT_DETAIL_TAB);
    setTabStates(createInitialTabStates());
    setIsSearching(false);
    setIsLoadingMore(false);
    loadMoreInFlightRef.current = false;
    initialTabLoadInFlightRef.current = {
      albums: false,
      singles: false,
      others: false,
    };
    setGroupReleases({});
    releasesRef.current = {};
    loadingRef.current.clear();
    setLoadingGroupIds({});
    setExpandedGroups({});
  }, []);

  useEffect(() => {
    resetDetailState();
  }, [artistId, artistName, resetDetailState]);

  const loadInitialTabPage = useCallback(
    async (tabKey: DetailTabKey) => {
      if (initialTabLoadInFlightRef.current[tabKey]) {
        return;
      }

      initialTabLoadInFlightRef.current[tabKey] = true;
      setIsSearching(true);
      setIsLoadingMore(false);
      loadMoreInFlightRef.current = false;

      try {
        await fetchTabPage(tabKey, 1, false);
      } catch {
        toast.error('Failed to load artist releases. Please try again.');
      } finally {
        initialTabLoadInFlightRef.current[tabKey] = false;
        setIsSearching(false);
      }
    },
    [fetchTabPage],
  );

  useEffect(() => {
    if (activeTabState.initialized) {
      return;
    }

    void loadInitialTabPage(activeTab);
  }, [activeTab, activeTabState.initialized, loadInitialTabPage]);

  const loadMore = useCallback(async () => {
    if (isSearching || !activeSearchPage.hasMore || loadMoreInFlightRef.current) {
      return;
    }

    loadMoreInFlightRef.current = true;
    setIsLoadingMore(true);
    try {
      await fetchTabPage(activeTab, activeSearchPage.page + 1, true);
    } catch {
      toast.error('Failed to load more artist releases. Please keep scrolling to retry.');
    } finally {
      loadMoreInFlightRef.current = false;
      setIsLoadingMore(false);
    }
  }, [activeSearchPage.hasMore, activeSearchPage.page, activeTab, fetchTabPage, isSearching]);

  useEffect(() => {
    if (!activeSearchPage.hasMore || isSearching) {
      return;
    }

    const target = loadMoreRef.current;
    if (!target) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry?.isIntersecting) {
          void loadMore();
        }
      },
      {
        root: null,
        rootMargin: '500px 0px',
        threshold: 0,
      },
    );

    observer.observe(target);

    return () => {
      observer.disconnect();
    };
  }, [activeSearchPage.groups.length, activeSearchPage.hasMore, isSearching, loadMore]);

  const openArtistDetailFromCard = useCallback(async (nameFromCard: string) => {
    const trimmed = nameFromCard.trim();
    if (!trimmed) return;

    try {
      if (trimmed.toLowerCase() === artistName.toLowerCase()) {
        await navigate({
          to: '/artists/$artistId',
          params: { artistId },
          search: { name: artistName, page: 1 },
        });
        return;
      }

      const artist = await resolveArtistEntityByName(trimmed);
      if (!artist) {
        toast.error('Could not find a matching artist detail page.');
        return;
      }

      await navigate({
        to: '/artists/$artistId',
        params: { artistId: artist.id },
        search: { name: artist.name, page: 1 },
      });
    } catch {
      toast.error('Failed to open artist detail page. Please try again.');
    }
  }, [artistId, artistName, navigate]);

  const loadReleasesForGroup = useCallback(
    async (releaseGroupId: string, silent = false) => {
      if (releasesRef.current[releaseGroupId]) {
        return releasesRef.current[releaseGroupId];
      }
      if (loadingRef.current.has(releaseGroupId)) {
        return undefined;
      }

      loadingRef.current.add(releaseGroupId);
      if (!silent) {
        setLoadingGroupIds((prev) => ({ ...prev, [releaseGroupId]: true }));
      }

      try {
        const result = await getReleaseGroupReleases(releaseGroupId);
        setGroupReleases((prev) => {
          if (prev[releaseGroupId]) return prev;
          const next = { ...prev, [releaseGroupId]: result };
          releasesRef.current = next;
          return next;
        });
        return result;
      } finally {
        loadingRef.current.delete(releaseGroupId);
        if (!silent) {
          setLoadingGroupIds((prev) => {
            const next = { ...prev };
            delete next[releaseGroupId];
            return next;
          });
        }
      }
    },
    [],
  );

  const toggleGroupExpanded = async (releaseGroupId: string) => {
    const isOpen = Boolean(expandedGroups[releaseGroupId]);
    const nextOpen = !isOpen;

    setExpandedGroups((prev) => ({
      ...prev,
      [releaseGroupId]: nextOpen,
    }));

    if (nextOpen) {
      await loadReleasesForGroup(releaseGroupId);
    }
  };

  const whileSaving = async (group: SearchResultGroup, change: () => Promise<unknown>) => {
    setSavingIds((ids) => new Set(ids).add(group.releaseGroupId));
    try {
      await change();
    } catch {
      toast.error(`Couldn't save "${group.title}". Please try again.`);
    } finally {
      setSavingIds((ids) => new Set([...ids].filter((id) => id !== group.releaseGroupId)));
    }
  };

  const saveEditions = (group: SearchResultGroup, editions: SearchRelease[]) =>
    whileSaving(group, () =>
      tickAlbum.mutateAsync({
        albumId: group.releaseGroupId,
        artist: group.artist,
        title: group.title,
        editions,
        releaseDate: group.firstReleaseDate,
      }),
    );

  const removeFromCollection = (group: SearchResultGroup) =>
    whileSaving(group, () => removeAlbum.mutateAsync(ownedRecords(collection, group)));

  // Any edition counts as having the album, so ticking doesn't ask which one.
  const toggleAlbum = (group: SearchResultGroup) => {
    const owned = ownedRecords(collection, group);
    if (owned.length === 0) void saveEditions(group, []);
    else if (isJustTicked(owned)) void removeFromCollection(group);
    else setAlbumToRemove(group);
  };

  const editionIdsOwned = (group: SearchResultGroup) =>
    ownedRecords(collection, group).flatMap((record) => record.musicBrainzId ?? []);

  const toggleOwnedEdition = (release: SearchRelease, group: SearchResultGroup) => {
    if (!release.musicBrainzId || savingIds.has(group.releaseGroupId)) return;
    const next = toggleEdition(null, group.releaseGroupId, editionIdsOwned(group), release.musicBrainzId);
    if (next.editionIds.length === 0) {
      setAlbumToRemove(group);
      return;
    }
    const releases = groupReleases[group.releaseGroupId]?.releases ?? [];
    void saveEditions(group, editionsToSave(next, releases, ownedRecords(collection, group)));
  };

  // Until the collection has loaded, every album would wrongly look unowned.
  const canTick = isCollectionLoaded && !isCollectionError;
  const sections =
    activeTab === 'albums' ? sectionArtistAlbums(activeSearchPage.groups) : [{ heading: '', groups: activeSearchPage.groups }];
  const progress =
    activeTab === 'albums' && canTick ? studioProgress(activeSearchPage.groups, activeSearchPage.hasMore, collection) : null;

  const totalLabel = activeSearchPage.isTotalExact
    ? `${activeSearchPage.total.toLocaleString()} matching release groups`
    : `${activeSearchPage.total.toLocaleString()}+ matching release groups`;

  return (
    <div className="p-4 md:p-8 pb-28 md:pb-24">
      <div className="mb-4">
        <Link
          to="/discover"
          search={{
            m: 'simple',
            st: 'artist',
            q: artistName,
            aid: artistId,
            an: artistName,
            page: 1,
          }}
          className="text-xs text-gray-400 hover:text-white transition-colors"
        >
          Back to Discover
        </Link>
      </div>

      <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-white">{artistName}</h2>
      <p className="text-xs text-gray-500 mt-1">Artist ID: {artistId}</p>

      <div className="mt-4 inline-flex rounded-xl border border-white/10 bg-vinyl-800/60 p-1">
        {DETAIL_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${activeTab === tab.key ? 'bg-vinyl-accent text-white' : 'text-gray-300 hover:text-white'
              }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {!isSearching && activeTabState.initialized && activeSearchPage.total > 0 && (
        <div className="mt-4 mb-4 text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
          {progress && (
            <span className="font-semibold text-green-400">{`You have ${progress.owned} of ${progress.total} studio albums`}</span>
          )}
          <span>{totalLabel}</span>
          <span>{`${activeSearchPage.groups.length.toLocaleString()} loaded`}</span>
        </div>
      )}

      {isSearching ? (
        <div className="space-y-3 mt-4" aria-label="Loading artist releases" role="status">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 bg-vinyl-800/60 rounded-2xl border border-white/5 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="mt-4 space-y-8">
          {sections.map(({ heading, groups }) => (
            <section key={heading}>
              {heading && <h3 className="mb-3 text-sm font-semibold text-gray-300">{heading}</h3>}
              <ReleaseGroupResultsList
                groups={groups}
                groupReleases={groupReleases}
                expandedGroups={expandedGroups}
                loadingGroupIds={loadingGroupIds}
                showReleaseCount={false}
                showFormatBuckets
                onToggleGroup={(group) => {
                  void toggleGroupExpanded(group.releaseGroupId);
                }}
                renderGroupAction={(group) =>
                  canTick && (
                    <AlbumTick
                      title={group.title}
                      isOwned={ownedRecords(collection, group).length > 0}
                      isSaving={savingIds.has(group.releaseGroupId)}
                      onToggle={() => toggleAlbum(group)}
                    />
                  )
                }
                preferences={representativePreferences}
                getTickedIds={editionIdsOwned}
                isReleaseActionDisabled={() => !canTick}
                onReleaseAction={toggleOwnedEdition}
                onArtistNameClick={(artistNameFromCard) => {
                  void openArtistDetailFromCard(artistNameFromCard);
                }}
              />
            </section>
          ))}
        </div>
      )}

      {!isSearching && activeTabState.initialized && activeSearchPage.total === 0 && (
        <div className="text-center text-gray-500 mt-10">No release groups found in this tab.</div>
      )}

      {!isSearching && activeTabState.initialized && activeSearchPage.total > 0 && (
        <div className="mt-8 flex flex-col items-center gap-2 text-xs text-gray-500">
          {activeSearchPage.hasMore ? (
            <>
              <div ref={loadMoreRef} className="h-8 w-full" />
              <span>{isLoadingMore ? 'Loading more…' : 'Scroll to load more'}</span>
            </>
          ) : (
            <span>All results loaded</span>
          )}
        </div>
      )}

      <ConfirmDialog
        open={albumToRemove !== null}
        title={`Remove "${albumToRemove?.title}"?`}
        description="Any editions, photo or notes saved with it will be removed too."
        confirmLabel="Remove"
        onConfirm={() => {
          if (albumToRemove) void removeFromCollection(albumToRemove);
          setAlbumToRemove(null);
        }}
        onCancel={() => setAlbumToRemove(null)}
      />
    </div>
  );
}
