import { useQuery } from '@tanstack/react-query';
import { Link, getRouteApi } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { celebrateFinished } from '../hooks/finishedArtist';
import { ListeningLinks } from '../components/ListeningLinks';
import { SimilarArtists } from '../components/SimilarArtists';
import { Segmented } from '../components/Segmented';
import { AlbumTickList } from '../components/AlbumTickList';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useCollectionQuery, useRemoveAlbumMutation, useTickAlbumMutation } from '../hooks/useCollection';
import { useRepresentativePreferences } from '../hooks/useRepresentativePreferences';
import { editionsToSave, toggleEdition } from '../lib/albumSelection';
import { isJustTicked, justFinishedStudioAlbums, ownedRecords, sectionArtistAlbums, studioProgress, type StudioProgress } from '../lib/artistAlbums';
import { getArtistListeningLinks } from '../services/artistService';
import { getReleaseGroupReleases, searchVinylReleaseGroups } from '../services/vinylService';
import { SearchGroupReleases, SearchRelease, SearchResultGroup, SearchResultPage } from '../types';

const routeApi = getRouteApi('/artists/$artistId');

const DETAIL_FETCH_PAGE_SIZE = 20;
const DEFAULT_DETAIL_TAB: DetailTabKey = 'albums';

type DetailTabKey = 'albums' | 'singles' | 'others';

interface DetailTabConfig {
  key: DetailTabKey;
  includePrimaryTypes?: string[];
  excludePrimaryTypes?: string[];
}

interface DetailTabState {
  initialized: boolean;
  page: SearchResultPage;
}

const DETAIL_TABS: DetailTabConfig[] = [
  { key: 'albums', includePrimaryTypes: ['album'] },
  { key: 'singles', includePrimaryTypes: ['single', 'ep'] },
  { key: 'others', excludePrimaryTypes: ['album', 'single', 'ep'] },
];

const DETAIL_TAB_LABELS: Record<DetailTabKey, string> = { albums: 'Albums', singles: 'Singles', others: 'Other' };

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
  const { data: collection, isFetched: isCollectionLoaded, isError: isCollectionError } = useCollectionQuery();
  const tickAlbum = useTickAlbumMutation();
  const removeAlbum = useRemoveAlbumMutation();
  // Whether each album being saved will be owned afterwards.
  const [saving, setSaving] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [albumToRemove, setAlbumToRemove] = useState<SearchResultGroup | null>(null);
  const representativePreferences = useRepresentativePreferences();

  const artistName = search.name?.trim() || 'Unknown Artist';

  const { data: listeningLinks } = useQuery({
    queryKey: ['listening-links', artistId],
    queryFn: () => getArtistListeningLinks(artistId),
    staleTime: Infinity,
    retry: false,
  });

  const [activeTab, setActiveTab] = useState<DetailTabKey>(DEFAULT_DETAIL_TAB);
  const [tabStates, setTabStates] = useState<Record<DetailTabKey, DetailTabState>>(createInitialTabStates);
  const [groupReleases, setGroupReleases] = useState<Record<string, SearchGroupReleases>>({});
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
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

  const loadReleasesForGroup = useCallback(
    async (releaseGroupId: string) => {
      if (releasesRef.current[releaseGroupId]) {
        return releasesRef.current[releaseGroupId];
      }
      if (loadingRef.current.has(releaseGroupId)) {
        return undefined;
      }

      loadingRef.current.add(releaseGroupId);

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
      }
    },
    [],
  );

  const toggleGroupExpanded = async ({ releaseGroupId, title }: SearchResultGroup) => {
    const setOpen = (isOpen: boolean) => setExpandedGroups((prev) => ({ ...prev, [releaseGroupId]: isOpen }));
    const isOpening = !expandedGroups[releaseGroupId];
    setOpen(isOpening);
    if (!isOpening) return;
    try {
      await loadReleasesForGroup(releaseGroupId);
    } catch {
      setOpen(false);
      toast.error(`Couldn't load the editions of "${title}". Please try again.`);
    }
  };

  const whileSaving = async (group: SearchResultGroup, willOwn: boolean, change: () => Promise<unknown>) => {
    setSaving((current) => new Map(current).set(group.releaseGroupId, willOwn));
    try {
      await change();
    } catch {
      toast.error(`Couldn't save "${group.title}". Please try again.`);
    } finally {
      setSaving((current) => new Map([...current].filter(([id]) => id !== group.releaseGroupId)));
    }
  };

  const saveEditions = (group: SearchResultGroup, editions: SearchRelease[]) =>
    whileSaving(group, true, () =>
      tickAlbum.mutateAsync({
        albumId: group.releaseGroupId,
        artist: group.artist,
        title: group.title,
        editions,
        releaseDate: group.firstReleaseDate,
      }),
    );

  const removeFromCollection = (group: SearchResultGroup) =>
    whileSaving(group, false, () => removeAlbum.mutateAsync(ownedRecords(collection, group)));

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
    if (!release.musicBrainzId || saving.has(group.releaseGroupId)) return;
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

  const previousProgress = useRef<StudioProgress | null>(null);
  useEffect(() => {
    if (justFinishedStudioAlbums(previousProgress.current, progress)) {
      celebrateFinished({ id: artistId, name: artistName });
    }
    previousProgress.current = progress;
  }, [progress?.owned, progress?.total, artistName]);

  const totalLabel = activeSearchPage.isTotalExact
    ? `${activeSearchPage.total.toLocaleString()} found`
    : `${activeSearchPage.total.toLocaleString()}+ found`;

  return (
    <div className="page p-4 md:p-8">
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

      <ListeningLinks kind="artist" name={search.name ?? ''} links={listeningLinks} />

      <SimilarArtists artistId={artistId} />

      <Segmented label="Releases to show" options={DETAIL_TAB_LABELS} value={activeTab} onChange={setActiveTab} className="mt-4 w-fit" />

      {progress && (
        <div aria-hidden="true" className="mt-4 h-1.5 max-w-sm overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-green-500 transition-[width] duration-500 ease-out"
            style={{ width: `${(progress.owned / progress.total) * 100}%` }}
          />
        </div>
      )}
      {!isSearching && activeTabState.initialized && activeSearchPage.total > 0 && (
        <div className="mt-2 mb-4 text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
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
            <div key={i} className="panel h-24 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="mt-4 space-y-8">
          {sections.map(({ heading, groups }) => (
            <section key={heading}>
              {heading && <h3 className="mb-3 text-sm font-semibold text-gray-300">{heading}</h3>}
              <AlbumTickList
                groups={groups}
                artistName={artistName}
                canTick={canTick}
                isOwned={(group) => saving.get(group.releaseGroupId) ?? ownedRecords(collection, group).length > 0}
                isSaving={(group) => saving.has(group.releaseGroupId)}
                onToggleAlbum={toggleAlbum}
                editions={groupReleases}
                openIds={expandedGroups}
                onToggleOpen={(group) => void toggleGroupExpanded(group)}
                tickedEditionIds={editionIdsOwned}
                onToggleEdition={toggleOwnedEdition}
                preferences={representativePreferences}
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
