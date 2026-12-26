import type { DetailsSource, RecordDetails } from '../../routes/recordDetails.js';
import { toRecordDetails, type MusicBrainzReleaseDetails } from './recordDetails.js';
import { db } from '../../db.js';
import { bestKnownByArtist } from './bestKnown.js';
import { buildQuickQuery, mostLikelyFirst } from './quickSearch.js';
import { listeningLinks, listeningRelations, type ListeningLinks, type UrlRelation } from './listeningLinks.js';
import { createResponseCache } from './responseCache.js';
import { createRateLimiter } from './requestRateLimiter.js';
import { buildLooseQuery, buildWiderQueries, closestAlbums, isPlaceholderArtist, isVariousArtists } from './sleeveSearch.js';
import { userAgent } from '../../userAgent.js';

const DEFAULT_GROUP_PAGE_SIZE = 10;
const MAX_GROUP_PAGE_SIZE = 25;
const RELEASE_LIMIT_PER_GROUP = 100;
const FLAT_SEARCH_LIMIT = 15;
// A loose search brings back a lot that isn't similar, so look through a full page of it.
const LOOSE_SEARCH_LIMIT = 100;
/** The most MusicBrainz returns at once. */
const QUICK_SEARCH_BATCH = 100;
const MAX_SIMILAR_ALBUMS = 10;
// Each one's cover is downloaded, so only the likeliest of a wider search.
const MAX_COVERS_PER_SEARCH = 30;
const ENTITY_SEARCH_DEFAULT_PAGE_SIZE = 10;
const ENTITY_SEARCH_MAX_PAGE_SIZE = 25;
// When MusicBrainz is overloaded it turns away most requests for seconds at a
// time and asks clients to pause and retry, so giving up early fails often.
const MAX_FETCH_ATTEMPTS = 6;
const MAX_RETRY_AFTER_MS = 5000;
// A big reissued classic has a couple of hundred editions; stop somewhere sensible.
const MAX_RELEASES_PER_GROUP = 300;

// MusicBrainz allows ~1 request/sec per IP (see their Rate Limiting docs).
// This app had zero outbound concurrency control — a single search page
// enriches ~10 candidates concurrently, each its own MusicBrainz call, which
// reliably tripped their rate limit. Every call funnels through this one
// limiter so dispatches are spaced out regardless of caller.
// Overridable via env var: tests mock fetch directly and set this to 0 so
// they don't pay real wall-clock time for inter-request spacing (must be
// set before this module is imported — see search.test.ts).
const rawMinRequestInterval = process.env.MUSICBRAINZ_MIN_REQUEST_INTERVAL_MS;
const MUSICBRAINZ_MIN_REQUEST_INTERVAL_MS = rawMinRequestInterval !== undefined ? Number(rawMinRequestInterval) : 1100;
const musicBrainzRateLimiter = createRateLimiter(MUSICBRAINZ_MIN_REQUEST_INTERVAL_MS);

// A release-group's release list rarely changes (new pressings appear
// occasionally, not hourly) — a persistent, shared cache means only the
// first request for a given group anywhere ever hits MusicBrainz, instead of
// every search-result enrichment AND every later "show releases"/quick-add
// paying the same cost independently.
const RELEASE_GROUP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const SEARCH_KEEP_MS = DAY_MS;
/** An artist's albums change far less often than what a search might find. */
const ARTIST_ALBUMS_KEEP_MS = 7 * DAY_MS;
const ARTIST_LINKS_KEEP_MS = 7 * DAY_MS;
const responseCache = createResponseCache();

interface MusicBrainzArtistCredit {
    name?: string;
    artist?: { id?: string; name?: string };
}

interface MusicBrainzSearchResponse {
    count?: number;
    offset?: number;
    releases?: MusicBrainzRelease[];
}

interface MusicBrainzReleaseBrowseResponse {
    'release-count'?: number;
    releases?: MusicBrainzRelease[];
}

interface MusicBrainzRelease {
    id: string;
    title: string;
    date?: string;
    country?: string;
    status?: string;
    disambiguation?: string;
    media?: Array<{ format?: string }>;
    'artist-credit'?: Array<{ artist?: { name?: string } }>;
    'release-group'?: { id?: string; title?: string; 'primary-type'?: string };
    tags?: Array<{ name: string; count: number }>;
    /** Only those from listeningRelations. */
    relations?: UrlRelation[];
}

interface MusicBrainzUrlRelation {
    type?: string;
    url?: { resource?: string };
}

interface MusicBrainzReleaseGroupDetailsResponse {
    relations?: MusicBrainzUrlRelation[];
}

interface MusicBrainzReleaseGroupSearchResult {
    id: string;
    title: string;
    'first-release-date'?: string;
    'primary-type'?: string;
    'secondary-types'?: string[];
    'artist-credit'?: MusicBrainzArtistCredit[];
    score?: number | string;
    /** How many editions it has. */
    count?: number;
}

interface MusicBrainzReleaseGroupSearchResponse {
    count?: number;
    offset?: number;
    'release-groups'?: MusicBrainzReleaseGroupSearchResult[];
}

interface MusicBrainzReleaseGroupBrowseResponse {
    'release-group-count'?: number;
    'release-group-offset'?: number;
    'release-groups'?: MusicBrainzReleaseGroupSearchResult[];
}

interface MusicBrainzArtistSearchResult {
    id: string;
    name: string;
    disambiguation?: string;
    country?: string;
    area?: { name?: string };
    'begin-area'?: { name?: string };
    'sort-name'?: string;
    type?: string;
    score?: number | string;
    'life-span'?: {
        begin?: string;
        end?: string;
        ended?: boolean | string;
    };
}

interface MusicBrainzArtistSearchResponse {
    count?: number;
    offset?: number;
    artists?: MusicBrainzArtistSearchResult[];
}

interface MusicBrainzLabelSearchResult {
    id: string;
    name: string;
    disambiguation?: string;
    country?: string;
    area?: { name?: string };
    'sort-name'?: string;
    type?: string;
    'label-code'?: number | string;
    score?: number | string;
}

interface MusicBrainzLabelSearchResponse {
    count?: number;
    offset?: number;
    labels?: MusicBrainzLabelSearchResult[];
}

interface CandidateReleaseGroup {
    releaseGroupId: string;
    title: string;
    artist: string;
    firstReleaseDate?: string;
    secondaryTypes?: string[];
    releaseGroupUrl: string;
    primaryType?: string;
}

// Search results are release-group-only: title/artist/type/date plus a
// cover-art URL (no MusicBrainz call — coverartarchive.org is just a static
// image path). Formats, release count, and discogs-master-url only exist
// once a group is deliberately expanded (see getReleaseGroupReleases) — see
// SearchGroupReleases. Fetching those eagerly for every one of ~10 search
// results is what used to make a single search take 10+ seconds under the
// MusicBrainz rate limiter (see requestRateLimiter.ts).
export interface ReleaseGroupListItem extends CandidateReleaseGroup {
    thumbnailUrl?: string;
}

export interface ArtistSearchEntity {
    id: string;
    name: string;
    disambiguation?: string;
    country?: string;
    area?: string;
    beginArea?: string;
    sortName?: string;
    type?: string;
    lifeSpanBegin?: string;
    lifeSpanEnd?: string;
    lifeSpanEnded?: boolean;
    score?: number;
}

export interface LabelSearchEntity {
    id: string;
    name: string;
    disambiguation?: string;
    country?: string;
    area?: string;
    sortName?: string;
    type?: string;
    labelCode?: string;
    score?: number;
}

export interface SearchEntitiesResponse<T> {
    query: string;
    page: number;
    pageSize: number;
    total: number;
    hasMore: boolean;
    entities: T[];
}

export interface SearchReleaseResult {
    id: string;
    artist: string;
    title: string;
    year?: string;
    releaseDate?: string;
    genre?: string;
    format?: string;
    country?: string;
    releaseStatus?: string;
    edition?: string;
    musicBrainzId?: string;
    releaseGroupId?: string;
    releaseGroupTitle?: string;
    releaseGroupUrl?: string;
    releaseUrl?: string;
    thumbnailUrl?: string;
    coverUrl?: string;
    dateAdded: number;
    notes?: string;
}

export interface SearchIntent {
    artist?: string;
    artistId?: string;
    title?: string;
    year?: string;
    label?: string;
    labelId?: string;
    format?: string;
    country?: string;
    primaryTypes?: string[];
    excludePrimaryTypes?: string[];
    discographyBrowse?: boolean;
}

/** 'quick' takes a title, an artist or both, and puts the best-known albums first. It has a single page. */
export type SearchMode = 'simple' | 'indexed' | 'quick';

export interface SearchGroupsRequest {
    query?: string;
    intent?: SearchIntent;
    mode?: SearchMode;
    page?: number;
    pageSize?: number;
}

export interface SearchGroupsResponse {
    query: string;
    page: number;
    pageSize: number;
    total: number;
    hasMore: boolean;
    isTotalExact: boolean;
    groups: ReleaseGroupListItem[];
}

interface SearchGroupReleases {
    releaseGroupId: string;
    availableFormats: string[];
    releases: SearchReleaseResult[];
}

export interface CatalogSearchGateway {
    searchReleasesByText(query: string, limit?: number): Promise<SearchReleaseResult[]>;
    searchGroups(input: SearchGroupsRequest): Promise<SearchGroupsResponse>;
    /** Albums with this title and artist. The year, and an artist like "Various Artists", only affect the order. */
    findSleeve(intent: SearchIntent, limit: number): Promise<SearchGroupsResponse>;
    /** Albums merely like this one, closest first, for when findSleeve finds nothing. Costs one MusicBrainz request. */
    findSimilarToSleeve(intent: SearchIntent): Promise<ReleaseGroupListItem[]>;
    /** Searches to find the album by its cover, each less specific than the last. Each costs one MusicBrainz request. */
    widerSleeveSearches(intent: SearchIntent): Array<() => Promise<ReleaseGroupListItem[]>>;
    getReleaseGroupReleases(releaseGroupId: string): Promise<SearchGroupReleases & { discogsMasterUrl?: string; listeningLinks: ListeningLinks }>;
    searchArtists(query: string, page?: number, pageSize?: number): Promise<SearchEntitiesResponse<ArtistSearchEntity>>;
    searchLabels(query: string, page?: number, pageSize?: number): Promise<SearchEntitiesResponse<LabelSearchEntity>>;
}

export function createMusicBrainzCatalogGateway(appName: string): CatalogSearchGateway {
    return {
        async searchReleasesByText(query, limit = FLAT_SEARCH_LIMIT) {
            const releases = await fetchReleasesByText(query, appName, limit);
            return releases
                .map((release) => mapRelease(release))
                .filter((release) => isVinylFormat(release.format));
        },

        async searchGroups(input) {
            const safePage = Math.max(1, Number(input.page ?? 1));
            const safePageSize = Math.max(
                1,
                Math.min(MAX_GROUP_PAGE_SIZE, Number(input.pageSize ?? DEFAULT_GROUP_PAGE_SIZE)),
            );

            if (input.mode === 'quick') {
                const query = buildQuickQuery(input.query ?? '');
                const groups = query ? await fetchMostLikelyGroups(query, appName, safePageSize) : [];
                return { query, page: 1, pageSize: safePageSize, total: groups.length, hasMore: false, isTotalExact: false, groups };
            }

            const useArtistDiscographyBrowse =
                input.mode === 'indexed' &&
                input.intent !== undefined &&
                shouldUseArtistDiscographyBrowse(input.intent);

            const mode = input.mode ?? 'simple';
            const querySource =
                useArtistDiscographyBrowse
                    ? buildArtistBrowseQueryDescription(input.intent!)
                    : mode === 'indexed' && input.intent
                    ? buildIndexedReleaseGroupQuery(input.intent)
                    : normalizeSearchInput(input.query ?? '');

            if (!querySource) {
                throw new Error('query is required');
            }

            const discoverPage =
                useArtistDiscographyBrowse
                    ? await collectArtistBrowseDiscoverPage(input.intent!, appName, safePage, safePageSize)
                    : mode === 'indexed'
                    ? await collectIndexedDiscoverPage(querySource, appName, safePage, safePageSize)
                    : await collectDiscoverPage(querySource, appName, safePage, safePageSize);

            return {
                query: querySource,
                page: safePage,
                pageSize: safePageSize,
                total: discoverPage.total,
                hasMore: discoverPage.hasMore,
                isTotalExact: discoverPage.isTotalExact,
                groups: discoverPage.groups,
            };
        },

        async findSleeve(intent, limit) {
            const query = buildSleeveQuery(intent);
            if (!query) {
                throw new Error('query is required');
            }
            const page = await collectIndexedDiscoverPage(query, appName, 1, Math.min(MAX_GROUP_PAGE_SIZE, limit));
            return { query, page: 1, pageSize: limit, ...page };
        },

        async findSimilarToSleeve(intent) {
            const query = buildLooseQuery(intent);
            if (!query) return [];
            const { groups } = await fetchReleaseGroupPage(query, appName, 0, LOOSE_SEARCH_LIMIT);
            return closestAlbums(intent, groups).slice(0, MAX_SIMILAR_ALBUMS);
        },

        widerSleeveSearches(intent) {
            return buildWiderQueries(intent).map((query) => async () => {
                const { groups } = await fetchReleaseGroupPage(query, appName, 0, LOOSE_SEARCH_LIMIT);
                return closestAlbums(intent, groups).slice(0, MAX_COVERS_PER_SEARCH);
            });
        },

        async getReleaseGroupReleases(releaseGroupId) {
            // Releases and discogs-master are cached independently and both are
            // only ever populated here — search itself never touches either
            // (see ReleaseGroupListItem). So the very first expand of a group
            // needs one MusicBrainz call for releases and one for discogs-master;
            // every expand after that (of this group, by anyone) needs zero.
            // Read the cache (sync — better-sqlite3) before the releases fetch,
            // since that fetch only ever writes the releases half and never
            // touches discogs fields either way.
            const cachedBeforeFetch = readReleaseGroupCache(releaseGroupId);
            const { availableFormats, rawReleases } = await getCachedReleasesForGroup(releaseGroupId, appName);

            let discogsMasterUrl = cachedBeforeFetch?.discogsMasterUrl;
            if (!cachedBeforeFetch?.discogsChecked) {
                discogsMasterUrl = await fetchReleaseGroupDiscogsMasterUrl(releaseGroupId, appName);
                writeDiscogsMasterUrlCache(releaseGroupId, discogsMasterUrl);
            }

            const mapped = rawReleases.map((release) => mapRelease(release, releaseGroupId));

            return {
                releaseGroupId,
                availableFormats,
                discogsMasterUrl,
                listeningLinks: listeningLinks('album', rawReleases.flatMap(({ relations = [] }) => relations)),
                releases: mapped,
            };
        },

        async searchArtists(query, page = 1, pageSize = ENTITY_SEARCH_DEFAULT_PAGE_SIZE) {
            const normalizedQuery = normalizeSearchInput(query);
            if (!normalizedQuery) {
                throw new Error('query is required');
            }

            const safePage = Math.max(1, Number(page ?? 1));
            const safePageSize = Math.max(
                1,
                Math.min(ENTITY_SEARCH_MAX_PAGE_SIZE, Number(pageSize ?? ENTITY_SEARCH_DEFAULT_PAGE_SIZE)),
            );
            const offset = (safePage - 1) * safePageSize;

            const response = await fetchArtistsByQuery(normalizedQuery, appName, safePageSize, offset);
            const entities = (response.artists ?? []).map(mapArtistEntity);
            const total = response.count ?? 0;

            return {
                query: normalizedQuery,
                page: safePage,
                pageSize: safePageSize,
                total,
                hasMore: offset + entities.length < total,
                entities,
            };
        },

        async searchLabels(query, page = 1, pageSize = ENTITY_SEARCH_DEFAULT_PAGE_SIZE) {
            const normalizedQuery = normalizeSearchInput(query);
            if (!normalizedQuery) {
                throw new Error('query is required');
            }

            const safePage = Math.max(1, Number(page ?? 1));
            const safePageSize = Math.max(
                1,
                Math.min(ENTITY_SEARCH_MAX_PAGE_SIZE, Number(pageSize ?? ENTITY_SEARCH_DEFAULT_PAGE_SIZE)),
            );
            const offset = (safePage - 1) * safePageSize;

            const response = await fetchLabelsByQuery(normalizedQuery, appName, safePageSize, offset);
            const entities = (response.labels ?? []).map(mapLabelEntity);
            const total = response.count ?? 0;

            return {
                query: normalizedQuery,
                page: safePage,
                pageSize: safePageSize,
                total,
                hasMore: offset + entities.length < total,
                entities,
            };
        },
    };
}

async function fetchReleaseGroupPage(
    query: string,
    appName: string,
    offset: number,
    pageSize: number,
): Promise<{ groups: ReleaseGroupListItem[]; rawCount: number }> {
    const response = await fetchReleaseGroupsByQuery(query, appName, pageSize, offset);
    const rawCount = response.count ?? 0;
    const candidates = (response['release-groups'] ?? []).map(mapReleaseGroupCandidate);
    const groups = candidates.map(toListItem);

    return { groups, rawCount };
}

/** The best of one big batch, as the best-known album can be a long way down MusicBrainz's own order. */
async function fetchMostLikelyGroups(query: string, appName: string, limit: number): Promise<ReleaseGroupListItem[]> {
    const response = await fetchReleaseGroupsByQuery(query, appName, QUICK_SEARCH_BATCH, 0);
    return mostLikelyFirst(response['release-groups'] ?? [])
        .slice(0, limit)
        .map(mapReleaseGroupCandidate)
        .map(toListItem);
}

async function collectDiscoverPage(
    query: string,
    appName: string,
    page: number,
    pageSize: number,
): Promise<{ groups: ReleaseGroupListItem[]; total: number; isTotalExact: boolean; hasMore: boolean }> {
    const normalizedQuery = normalizeSearchInput(query);
    const exactQuery = buildExactSearchQuery(normalizedQuery);
    const offset = (page - 1) * pageSize;

    const exactPage = await fetchReleaseGroupPage(exactQuery, appName, offset, pageSize);
    const exactTotal = exactPage.rawCount;

    const canUseFallback = normalizedQuery.includes(' ');
    const fallbackQuery = canUseFallback ? buildFallbackSearchQuery(normalizedQuery) : exactQuery;
    const hasDistinctFallback = canUseFallback && fallbackQuery !== exactQuery;

    if (offset >= exactTotal && hasDistinctFallback) {
        const fallbackOffset = offset - exactTotal;
        const fallbackPage = await fetchReleaseGroupPage(fallbackQuery, appName, fallbackOffset, pageSize);
        const total = exactTotal + fallbackPage.rawCount;
        const hasMore = fallbackOffset + fallbackPage.groups.length < fallbackPage.rawCount;

        return { groups: fallbackPage.groups, total, isTotalExact: true, hasMore };
    }

    const hasMore = offset + exactPage.groups.length < exactTotal;
    return { groups: exactPage.groups, total: exactTotal, isTotalExact: true, hasMore };
}

async function collectIndexedDiscoverPage(
    indexedQuery: string,
    appName: string,
    page: number,
    pageSize: number,
): Promise<{ groups: ReleaseGroupListItem[]; total: number; isTotalExact: boolean; hasMore: boolean }> {
    const offset = (page - 1) * pageSize;
    const pageResult = await fetchReleaseGroupPage(indexedQuery, appName, offset, pageSize);
    const hasMore = offset + pageResult.groups.length < pageResult.rawCount;
    return {
        groups: pageResult.groups,
        total: pageResult.rawCount,
        isTotalExact: true,
        hasMore,
    };
}

async function collectArtistBrowseDiscoverPage(
    intent: SearchIntent,
    appName: string,
    page: number,
    pageSize: number,
): Promise<{ groups: ReleaseGroupListItem[]; total: number; isTotalExact: boolean; hasMore: boolean }> {
    const artistId = intent.artistId?.trim();
    if (!artistId) {
        throw new Error('artistId is required for artist discography browse');
    }

    const primaryTypes = normalizePrimaryTypes(intent.primaryTypes);
    const typeFilter = primaryTypes.length > 0 ? primaryTypes.join('|') : undefined;
    const allCandidates = await fetchAllReleaseGroupCandidatesByArtistBrowse(artistId, typeFilter, appName);
    const sortedCandidates = allCandidates.sort((a, b) => compareDiscographyCandidates(a, b));

    const offset = (page - 1) * pageSize;
    const pageCandidates = sortedCandidates.slice(offset, offset + pageSize);
    const groups = pageCandidates.map(toListItem);
    const hasMore = offset + groups.length < sortedCandidates.length;

    return {
        groups,
        total: sortedCandidates.length,
        isTotalExact: true,
        hasMore,
    };
}

export async function fetchAllReleaseGroupCandidatesByArtistBrowse(
    artistId: string,
    typeFilter: string | undefined,
    appName: string,
): Promise<CandidateReleaseGroup[]> {
    const MAX_BROWSE_PAGE_SIZE = 100;
    const gathered: MusicBrainzReleaseGroupSearchResult[] = [];
    let offset = 0;
    let total = 0;

    do {
        const response = await fetchReleaseGroupsByArtistBrowse(
            artistId,
            appName,
            MAX_BROWSE_PAGE_SIZE,
            offset,
            typeFilter,
        );
        const groups = response['release-groups'] ?? [];
        total = response['release-group-count'] ?? groups.length;
        gathered.push(...groups);
        offset += groups.length;

        if (groups.length === 0) {
            break;
        }
    } while (offset < total);

    return gathered.map(mapReleaseGroupCandidate);
}

function isRetryableStatus(status: number): boolean {
    return status === 429 || status === 502 || status === 503 || status === 504;
}

function isRetryableFetchError(err: unknown): boolean {
    if (err instanceof DOMException) return err.name === 'TimeoutError' || err.name === 'AbortError';
    return err instanceof TypeError;
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// Schedules the actual network attempt through the shared limiter, so this
// logical call's dispatch is spaced out from every other MusicBrainz call
// happening anywhere in the app. Internal retries (below) are already
// delayed by their own backoff and don't re-enter the limiter — they're a
// follow-up to a call that already took its turn, not new concurrent load.
/** How long the server asked us to wait, on top of the limiter's own spacing. */
function retryAfterMs(res: Response): number {
    const seconds = Number(res.headers.get('retry-after'));
    return Number.isFinite(seconds) ? Math.min(Math.max(seconds * 1000, 0), MAX_RETRY_AFTER_MS) : 0;
}

/** Every attempt takes its own turn in the rate limiter, so retries never push us over the limit. */
export async function fetchMusicBrainz(url: string, appName: string, maxAttempts = MAX_FETCH_ATTEMPTS): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
        const isLastAttempt = attempt === maxAttempts;
        try {
            const res = await musicBrainzRateLimiter.schedule(() =>
                fetch(url, {
                    headers: {
                        'User-Agent': userAgent(appName),
                        Accept: 'application/json',
                    },
                    signal: AbortSignal.timeout(8000),
                }),
            );
            if (res.ok || !isRetryableStatus(res.status) || isLastAttempt) return res;

            console.warn(`[search] MusicBrainz request retrying after status ${res.status} (attempt ${attempt}): ${url}`);
            await sleep(retryAfterMs(res));
        } catch (err) {
            if (!isRetryableFetchError(err) || isLastAttempt) throw err;
            console.warn(`[search] MusicBrainz request retrying after error (attempt ${attempt}): ${url} — ${String(err)}`);
        }
    }
}

/** Asks MusicBrainz for a list, or uses the answer someone else got lately. */
function loadShared<T>(
    url: URL,
    appName: string,
    keepMs: number,
    what: string,
    trim = (answer: T): T => answer,
): Promise<T> {
    return responseCache.load(url.toString(), keepMs, async () => {
        const res = await fetchMusicBrainz(url.toString(), appName);
        if (!res.ok) {
            throw new Error(`MusicBrainz ${what} failed (${res.status})`);
        }
        return trim((await res.json()) as T);
    });
}

/** Only what's used, as artists' aliases and lists of editions make up most of a search's answer. */
function trimGroups({ count, 'release-groups': groups = [] }: MusicBrainzReleaseGroupSearchResponse): MusicBrainzReleaseGroupSearchResponse {
    return {
        count,
        'release-groups': groups.map((group) => ({
            id: group.id,
            title: group.title,
            'first-release-date': group['first-release-date'],
            'primary-type': group['primary-type'],
            'secondary-types': group['secondary-types'],
            'artist-credit': group['artist-credit']?.slice(0, 1).map(({ name, artist }) => ({ name, artist: { name: artist?.name } })),
            score: group.score,
            count: group.count,
        })),
    };
}

async function fetchReleasesByText(
    query: string,
    appName: string,
    limit: number,
): Promise<MusicBrainzRelease[]> {
    const data = await fetchReleasesByQuery(query.trim(), appName, limit, 0);
    return data.releases ?? [];
}

async function fetchReleasesByQuery(
    query: string,
    appName: string,
    limit: number,
    offset: number,
): Promise<MusicBrainzSearchResponse> {
    const url = new URL('https://musicbrainz.org/ws/2/release');
    url.searchParams.set('query', query);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('type', 'album');
    url.searchParams.set('inc', 'media');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));

    return loadShared<MusicBrainzSearchResponse>(url, appName, SEARCH_KEEP_MS, 'release search');
}

async function fetchReleaseGroupsByQuery(
    query: string,
    appName: string,
    limit: number,
    offset: number,
): Promise<MusicBrainzReleaseGroupSearchResponse> {
    const url = new URL('https://musicbrainz.org/ws/2/release-group');
    url.searchParams.set('query', query);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('type', 'album');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));

    return loadShared<MusicBrainzReleaseGroupSearchResponse>(url, appName, SEARCH_KEEP_MS, 'release-group search', trimGroups);
}

async function fetchReleaseGroupsByArtistBrowse(
    artistId: string,
    appName: string,
    limit: number,
    offset: number,
    typeFilter?: string,
): Promise<MusicBrainzReleaseGroupBrowseResponse> {
    const url = new URL('https://musicbrainz.org/ws/2/release-group');
    url.searchParams.set('artist', artistId);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));
    url.searchParams.set('inc', 'artist-credits');
    url.searchParams.set('release-group-status', 'website-default');

    if (typeFilter) {
        url.searchParams.set('type', typeFilter);
    }

    return loadShared<MusicBrainzReleaseGroupBrowseResponse>(url, appName, ARTIST_ALBUMS_KEEP_MS, 'release-group browse');
}

async function fetchArtistsByQuery(
    query: string,
    appName: string,
    limit: number,
    offset: number,
): Promise<MusicBrainzArtistSearchResponse> {
    const url = new URL('https://musicbrainz.org/ws/2/artist');
    url.searchParams.set('query', query);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));

    return loadShared<MusicBrainzArtistSearchResponse>(url, appName, SEARCH_KEEP_MS, 'artist search');
}

async function fetchLabelsByQuery(
    query: string,
    appName: string,
    limit: number,
    offset: number,
): Promise<MusicBrainzLabelSearchResponse> {
    const url = new URL('https://musicbrainz.org/ws/2/label');
    url.searchParams.set('query', query);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('limit', String(limit));
    url.searchParams.set('offset', String(offset));

    return loadShared<MusicBrainzLabelSearchResponse>(url, appName, SEARCH_KEEP_MS, 'label search');
}

function mapReleaseGroupCandidate(rg: MusicBrainzReleaseGroupSearchResult): CandidateReleaseGroup {
    return {
        releaseGroupId: rg.id,
        title: rg.title,
        artist: getArtistName(rg['artist-credit']),
        firstReleaseDate: rg['first-release-date'],
        secondaryTypes: rg['secondary-types'],
        releaseGroupUrl: `https://musicbrainz.org/release-group/${rg.id}`,
        primaryType: rg['primary-type'],
    };
}

function mapArtistEntity(artist: MusicBrainzArtistSearchResult): ArtistSearchEntity {
    return {
        id: artist.id,
        name: artist.name,
        disambiguation: artist.disambiguation,
        country: artist.country,
        area: artist.area?.name,
        beginArea: artist['begin-area']?.name,
        sortName: artist['sort-name'],
        type: artist.type,
        lifeSpanBegin: artist['life-span']?.begin,
        lifeSpanEnd: artist['life-span']?.end,
        lifeSpanEnded: toBoolean(artist['life-span']?.ended),
        score: toNumber(artist.score),
    };
}

function mapLabelEntity(label: MusicBrainzLabelSearchResult): LabelSearchEntity {
    return {
        id: label.id,
        name: label.name,
        disambiguation: label.disambiguation,
        country: label.country,
        area: label.area?.name,
        sortName: label['sort-name'],
        type: label.type,
        labelCode: label['label-code'] !== undefined ? String(label['label-code']) : undefined,
        score: toNumber(label.score),
    };
}

interface ReleaseGroupCacheRow {
    release_group_id: string;
    available_formats: string;
    raw_releases: string;
    discogs_master_url: string | null;
    discogs_checked: number;
    fetched_at: number;
}

interface ReleaseGroupCacheEntry {
    availableFormats: string[];
    rawReleases: MusicBrainzRelease[];
    discogsMasterUrl?: string;
    discogsChecked: boolean;
}

function readReleaseGroupCache(releaseGroupId: string): ReleaseGroupCacheEntry | undefined {
    const row = db
        .prepare('SELECT * FROM release_group_cache WHERE release_group_id = ?')
        .get(releaseGroupId) as ReleaseGroupCacheRow | undefined;
    if (!row) return undefined;
    if (Date.now() - row.fetched_at > RELEASE_GROUP_CACHE_TTL_MS) return undefined;

    return {
        availableFormats: JSON.parse(row.available_formats),
        rawReleases: JSON.parse(row.raw_releases),
        discogsMasterUrl: row.discogs_master_url ?? undefined,
        discogsChecked: Boolean(row.discogs_checked),
    };
}

function writeReleaseGroupReleasesCache(
    releaseGroupId: string,
    availableFormats: string[],
    rawReleases: MusicBrainzRelease[],
): void {
    // Leaves discogs_master_url/discogs_checked alone on conflict — this is
    // only called after a fresh releases fetch (cache miss or expired), and
    // must not clobber a discogs lookup that's already been cached.
    db.prepare(
        `INSERT INTO release_group_cache (release_group_id, available_formats, raw_releases, discogs_master_url, discogs_checked, fetched_at)
         VALUES (?, ?, ?, NULL, 0, ?)
         ON CONFLICT(release_group_id) DO UPDATE SET
           available_formats = excluded.available_formats,
           raw_releases = excluded.raw_releases,
           fetched_at = excluded.fetched_at`,
    ).run(releaseGroupId, JSON.stringify(availableFormats), JSON.stringify(rawReleases), Date.now());
}

function writeDiscogsMasterUrlCache(releaseGroupId: string, discogsMasterUrl: string | undefined): void {
    db.prepare('UPDATE release_group_cache SET discogs_master_url = ?, discogs_checked = 1 WHERE release_group_id = ?')
        .run(discogsMasterUrl ?? null, releaseGroupId);
}

/**
 * Cache-first release list for a group: a hit avoids ever calling
 * MusicBrainz. Shared by search-time enrichment and the expand/quick-add
 * endpoint so whichever runs first warms the cache for the other.
 */
async function getCachedReleasesForGroup(
    releaseGroupId: string,
    appName: string,
): Promise<{ availableFormats: string[]; rawReleases: MusicBrainzRelease[] }> {
    const cached = readReleaseGroupCache(releaseGroupId);
    if (cached) {
        return { availableFormats: cached.availableFormats, rawReleases: cached.rawReleases };
    }

    const rawReleases = await fetchReleasesByGroupId(releaseGroupId, appName);
    const availableFormats = Array.from(new Set(rawReleases.map((release) => getReleaseFormat(release.media) ?? 'Unknown')));
    writeReleaseGroupReleasesCache(releaseGroupId, availableFormats, rawReleases);
    return { availableFormats, rawReleases };
}

function toListItem(candidate: CandidateReleaseGroup): ReleaseGroupListItem {
    return {
        ...candidate,
        thumbnailUrl: `https://coverartarchive.org/release-group/${candidate.releaseGroupId}/front-250`,
    };
}

/**
 * Lists an album's editions with a direct lookup, not a search: MusicBrainz
 * turns searches away first when it's busy.
 */
async function fetchReleasesByGroupId(
    releaseGroupId: string,
    appName: string,
): Promise<MusicBrainzRelease[]> {
    const releases: MusicBrainzRelease[] = [];

    while (releases.length < MAX_RELEASES_PER_GROUP) {
        const url = new URL('https://musicbrainz.org/ws/2/release');
        url.searchParams.set('release-group', releaseGroupId);
        url.searchParams.set('fmt', 'json');
        url.searchParams.set('inc', 'media artist-credits release-groups url-rels');
        url.searchParams.set('limit', String(RELEASE_LIMIT_PER_GROUP));
        url.searchParams.set('offset', String(releases.length));

        const res = await fetchMusicBrainz(url.toString(), appName);

        // Must throw rather than return []: the result is cached, so a real
        // 29-release album would look permanently empty.
        if (!res.ok) {
            throw new Error(`MusicBrainz release lookup failed for release-group ${releaseGroupId}: ${res.status}`);
        }

        const page = (await res.json()) as MusicBrainzReleaseBrowseResponse;
        const found = page.releases ?? [];
        releases.push(...found.map((release) => ({ ...release, relations: listeningRelations('album', release.relations) })));
        // Pages can be shorter than the limit, so only the total says when it's done.
        if (found.length === 0 || releases.length >= (page['release-count'] ?? 0)) break;
    }

    return releases;
}

async function fetchReleaseGroupDiscogsMasterUrl(
    releaseGroupId: string,
    appName: string,
): Promise<string | undefined> {
    const url = new URL(`https://musicbrainz.org/ws/2/release-group/${releaseGroupId}`);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('inc', 'url-rels');

    try {
        // Only a nicer Discogs link, so it isn't worth keeping the user waiting.
        const res = await fetchMusicBrainz(url.toString(), appName, 2);

        if (!res.ok) {
            return undefined;
        }

        const data = (await res.json()) as MusicBrainzReleaseGroupDetailsResponse;
        return getDiscogsMasterUrlFromRelations(data.relations);
    } catch {
        return undefined;
    }
}

/** An album's genres, those with the most votes first. Throws if MusicBrainz couldn't answer. */
/** Null if MusicBrainz doesn't have it any more. Without an edition, any pressing of the album has its songs. */
export async function fetchRecordDetails(source: DetailsSource, appName: string): Promise<RecordDetails | null> {
    const isEdition = 'releaseId' in source;
    const url = new URL(`https://musicbrainz.org/ws/2/release${isEdition ? `/${encodeURIComponent(source.releaseId)}` : ''}`);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('inc', 'recordings labels media');
    if (!isEdition) {
        url.searchParams.set('release-group', source.releaseGroupId);
        url.searchParams.set('status', 'official');
        url.searchParams.set('limit', '25');
    }

    const res = await fetchMusicBrainz(url.toString(), appName);
    if (!res.ok) {
        if (res.status === 400 || res.status === 404) return null;
        throw new Error(`MusicBrainz answered ${res.status}`);
    }
    if (isEdition) return toRecordDetails((await res.json()) as MusicBrainzReleaseDetails);

    const { releases = [] } = (await res.json()) as { releases?: MusicBrainzReleaseDetails[] };
    const onVinyl = releases.find(({ media }) => media?.some(({ format }) => format?.includes('Vinyl')));
    const release = onVinyl ?? releases[0];
    // Its label and barcode are only right for that edition.
    return release ? { songs: toRecordDetails(release).songs } : null;
}

/** The first artist an album is credited to. Null when the album has been removed. */
export async function fetchReleaseGroupArtist(releaseGroupId: string, appName: string): Promise<{ id: string; name: string } | null> {
    const url = new URL(`https://musicbrainz.org/ws/2/release-group/${encodeURIComponent(releaseGroupId)}`);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('inc', 'artist-credits');

    const res = await fetchMusicBrainz(url.toString(), appName);
    if (!res.ok) {
        if (res.status === 400 || res.status === 404) return null;
        throw new Error(`MusicBrainz answered ${res.status}`);
    }
    const { 'artist-credit': credits = [] } = (await res.json()) as { 'artist-credit'?: Array<{ artist: { id: string; name: string } }> };
    const artist = credits[0]?.artist;
    return artist ? { id: artist.id, name: artist.name } : null;
}

/** Where to listen to an artist. Remembered for everyone. */
export async function fetchArtistListeningLinks(artistId: string, appName: string): Promise<ListeningLinks> {
    const url = new URL(`https://musicbrainz.org/ws/2/artist/${encodeURIComponent(artistId)}`);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('inc', 'url-rels');
    const { relations } = await loadShared<{ relations?: UrlRelation[] }>(url, appName, ARTIST_LINKS_KEEP_MS, 'artist links', (artist) => ({
        relations: listeningRelations('artist', artist.relations),
    }));
    return listeningLinks('artist', relations);
}

/** Who made each album, all in one request. Leaves out albums MusicBrainz no longer has. */
export async function fetchArtistsOfAlbums(albumIds: string[], appName: string): Promise<Map<string, { id: string; name: string }>> {
    const url = new URL('https://musicbrainz.org/ws/2/release-group');
    url.searchParams.set('query', `rgid:(${albumIds.join(' OR ')})`);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('limit', '100');

    const res = await fetchMusicBrainz(url.toString(), appName);
    if (!res.ok) throw new Error(`MusicBrainz answered ${res.status}`);
    const { 'release-groups': groups = [] } = (await res.json()) as {
        'release-groups'?: Array<{ id: string; 'artist-credit'?: Array<{ artist: { id: string; name: string } }> }>;
    };
    return new Map(
        groups.flatMap(({ id, 'artist-credit': credits }) => {
            const artist = credits?.[0]?.artist;
            return artist ? [[id, { id: artist.id, name: artist.name }] as const] : [];
        }),
    );
}

/** A few of each artist's best-known studio albums, all in one request. At most 100 albums are looked at, so ask about a few artists at a time. */
export async function fetchBestKnownAlbums(artistIds: string[], perArtist: number, appName: string): Promise<Map<string, ReleaseGroupListItem[]>> {
    const url = new URL('https://musicbrainz.org/ws/2/release-group');
    url.searchParams.set('query', `arid:(${artistIds.join(' OR ')}) AND primarytype:album AND NOT secondarytype:* AND status:official`);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('limit', '100');

    const res = await fetchMusicBrainz(url.toString(), appName);
    if (!res.ok) throw new Error(`MusicBrainz answered ${res.status}`);
    const { 'release-groups': groups = [] } = (await res.json()) as MusicBrainzReleaseGroupSearchResponse;
    const best = bestKnownByArtist(groups, artistIds, perArtist);
    return new Map([...best].map(([id, albums]) => [id, albums.map(mapReleaseGroupCandidate).map(toListItem)]));
}

/** An artist's studio albums, as their page lists them. */
export async function fetchStudioAlbums(artistId: string, appName: string): Promise<ReleaseGroupListItem[]> {
    const albums = await fetchAllReleaseGroupCandidatesByArtistBrowse(artistId, 'album', appName);
    return albums
        .filter(({ secondaryTypes = [] }) => secondaryTypes.length === 0)
        .sort(compareDiscographyCandidates)
        .map(toListItem);
}

export async function fetchReleaseGroupGenres(releaseGroupId: string, appName: string): Promise<string[]> {
    const url = new URL(`https://musicbrainz.org/ws/2/release-group/${encodeURIComponent(releaseGroupId)}`);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('inc', 'genres');

    const res = await fetchMusicBrainz(url.toString(), appName, 1);
    if (!res.ok) {
        // An album that's been removed will never have genres, so there's no point asking again.
        if (res.status === 400 || res.status === 404) return [];
        throw new Error(`MusicBrainz answered ${res.status}`);
    }
    const { genres = [] } = (await res.json()) as { genres?: Array<{ name: string; count: number }> };
    return genres.sort((a, b) => b.count - a.count).map(({ name }) => name);
}

function mapRelease(
    release: MusicBrainzRelease,
    fallbackGroupId?: string,
): SearchReleaseResult {
    const artist = getArtistName(release['artist-credit']);
    const year = release.date ? release.date.slice(0, 4) : undefined;
    const genre =
        release['release-group']?.['primary-type'] ??
        release.tags?.[0]?.name ??
        undefined;
    const format = getReleaseFormat(release.media);
    const releaseGroupId = release['release-group']?.id ?? fallbackGroupId;

    return {
        id: `search-${release.id}`,
        artist,
        title: release.title,
        year,
        releaseDate: release.date,
        genre,
        format,
        country: release.country,
        releaseStatus: release.status,
        edition: release.disambiguation,
        musicBrainzId: release.id,
        releaseGroupId,
        releaseGroupTitle: release['release-group']?.title,
        releaseGroupUrl: releaseGroupId
            ? `https://musicbrainz.org/release-group/${releaseGroupId}`
            : undefined,
        releaseUrl: `https://musicbrainz.org/release/${release.id}`,
        thumbnailUrl: releaseGroupId
            ? `https://coverartarchive.org/release-group/${releaseGroupId}/front-250`
            : undefined,
        dateAdded: Date.now(),
        coverUrl: `https://coverartarchive.org/release/${release.id}/front-250`,
        notes: `MusicBrainz ID: ${release.id}`,
    };
}

function getReleaseFormat(media: Array<{ format?: string }> | undefined): string | undefined {
    if (!media?.length) return undefined;
    const formats = media
        .map((m) => m.format?.trim())
        .filter((format): format is string => Boolean(format));
    if (formats.length === 0) return undefined;
    return Array.from(new Set(formats)).join(' / ');
}

function isVinylFormat(format: string | undefined): boolean {
    if (!format) return false;
    return /vinyl|\blp\b/i.test(format);
}

function getArtistName(credits: MusicBrainzArtistCredit[] | undefined): string {
    return credits?.[0]?.artist?.name ?? credits?.[0]?.name ?? 'Unknown Artist';
}

function getDiscogsMasterUrlFromRelations(
    relations: MusicBrainzUrlRelation[] | undefined,
): string | undefined {
    if (!relations?.length) return undefined;

    const discogsUrls = relations
        .filter((relation) => relation.type?.toLowerCase() === 'discogs')
        .map((relation) => relation.url?.resource?.trim())
        .filter((resource): resource is string => Boolean(resource))
        .filter((resource) => /discogs\.com/i.test(resource));

    if (discogsUrls.length === 0) return undefined;

    return discogsUrls.find((resource) => /\/master\/\d+/i.test(resource));
}

function normalizeSearchInput(input: string): string {
    return input
        .replace(/\|\||&&/g, ' ')
        .replace(/[+\-!(){}\[\]^"~*?:\\/]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function escapeLuceneTerm(term: string): string {
    return term.replace(/(\|\||&&|[+\-!(){}\[\]^"~*?:\\/])/g, '\\$1');
}

function escapeLucenePhrase(term: string): string {
    return term.replace(/\\/g, '\\\\').replace(/"/g, '\\"').trim();
}

function buildExactSearchQuery(normalizedInput: string): string {
    const phrase = normalizedInput
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"');

    return `(releasegroup:"${phrase}" OR release:"${phrase}" OR artist:"${phrase}")`;
}

function buildFallbackSearchQuery(normalizedInput: string): string {
    const terms = normalizedInput
        .split(' ')
        .map((term) => escapeLuceneTerm(term.trim()))
        .filter((term) => Boolean(term));

    if (terms.length === 0) {
        return buildExactSearchQuery(normalizedInput);
    }

    if (terms.length === 1) {
        const [term] = terms;
        return `(releasegroup:${term} OR release:${term} OR artist:${term})`;
    }

    const allTerms = terms.join(' AND ');
    return `(releasegroup:(${allTerms}) OR release:(${allTerms}) OR artist:(${allTerms}))`;
}

function normalizePrimaryTypes(values: string[] | undefined): string[] {
    return (values ?? [])
        .map((value) => value.trim().toLowerCase())
        .filter((value) => value.length > 0);
}

function shouldUseArtistDiscographyBrowse(intent: SearchIntent): boolean {
    if (!intent.discographyBrowse) return false;
    if (!intent.artistId?.trim()) return false;
    if (intent.title?.trim()) return false;
    if (intent.year?.trim()) return false;
    if (intent.label?.trim()) return false;
    if (intent.labelId?.trim()) return false;
    if (intent.country?.trim()) return false;
    if (intent.format?.trim()) return false;

    const includeTypes = normalizePrimaryTypes(intent.primaryTypes);
    const excludeTypes = normalizePrimaryTypes(intent.excludePrimaryTypes);
    return includeTypes.length > 0 && excludeTypes.length === 0;
}

function buildArtistBrowseQueryDescription(intent: SearchIntent): string {
    const artistId = intent.artistId?.trim() ?? '';
    const includeTypes = normalizePrimaryTypes(intent.primaryTypes);
    const typePart = includeTypes.length > 0 ? includeTypes.join('|') : 'all';
    return `artist:${artistId} type:${typePart} release-group-status:website-default`;
}

export function compareDiscographyCandidates(a: CandidateReleaseGroup, b: CandidateReleaseGroup): number {
    const primaryTypeOrder = (value: string | undefined): number => {
        const normalized = value?.trim().toLowerCase() ?? '';
        if (normalized === 'album') return 0;
        if (normalized === 'single') return 1;
        if (normalized === 'ep') return 2;
        return 3;
    };

    const secondaryWeight = (values: string[] | undefined): number => {
        if (!values || values.length === 0) return 0;
        const normalized = values.map((value) => value.trim().toLowerCase());
        if (normalized.some((value) => value === 'compilation')) return 2;
        if (normalized.some((value) => value === 'live')) return 3;
        return 1;
    };

    const parseYear = (value: string | undefined): number => {
        if (!value) return Number.MAX_SAFE_INTEGER;
        const parsed = Number(value.slice(0, 4));
        return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
    };

    const primaryDiff = primaryTypeOrder(a.primaryType) - primaryTypeOrder(b.primaryType);
    if (primaryDiff !== 0) return primaryDiff;

    const secondaryDiff = secondaryWeight(a.secondaryTypes) - secondaryWeight(b.secondaryTypes);
    if (secondaryDiff !== 0) return secondaryDiff;

    const yearDiff = parseYear(a.firstReleaseDate) - parseYear(b.firstReleaseDate);
    if (yearDiff !== 0) return yearDiff;

    return a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
}

function buildIndexedReleaseGroupQuery(intent: SearchIntent): string {
    const clauses: string[] = [];
    const normalizedArtistId = intent.artistId?.trim();
    const normalizedLabelId = intent.labelId?.trim();
    const normalizedLabel = intent.label?.trim();
    const includePrimaryTypes = normalizePrimaryTypes(intent.primaryTypes);
    const excludePrimaryTypes = normalizePrimaryTypes(intent.excludePrimaryTypes);

    if (normalizedArtistId) {
        clauses.push(`arid:${escapeLuceneTerm(normalizedArtistId)}`);
    } else if (intent.artist?.trim()) {
        const artist = escapeLucenePhrase(intent.artist);
        clauses.push(`(artist:"${artist}" OR artistname:"${artist}")`);
    }

    if (intent.title?.trim()) {
        const title = escapeLucenePhrase(intent.title);
        clauses.push(`(releasegroup:"${title}" OR release:"${title}")`);
    }

    if (intent.year?.trim()) {
        const year = intent.year.trim().slice(0, 4).replace(/[^0-9]/g, '');
        if (year.length === 4) {
            clauses.push(`firstreleasedate:${year}`);
        }
    }

    if (normalizedLabelId) {
        clauses.push(`laid:${escapeLuceneTerm(normalizedLabelId)}`);
    }

    // Name-based label terms remain intentionally non-strict when combined
    // with other clauses. Real MusicBrainz probes showed strict label-name
    // AND conditions can collapse relevant artist/title/year matches.
    // Label-only searches still support a direct label name clause.
    if (normalizedLabel && clauses.length === 0) {
        return `label:"${escapeLucenePhrase(normalizedLabel)}"`;
    }

    if (intent.country?.trim()) {
        clauses.push(`country:${escapeLuceneTerm(intent.country.trim().toLowerCase())}`);
    }

    if (intent.format?.trim()) {
        clauses.push(`format:${escapeLuceneTerm(intent.format.trim())}`);
    }

    if (includePrimaryTypes.length === 1) {
        clauses.push(`primarytype:${escapeLuceneTerm(includePrimaryTypes[0] ?? '')}`);
    } else if (includePrimaryTypes.length > 1) {
        clauses.push(`(${includePrimaryTypes.map((value) => `primarytype:${escapeLuceneTerm(value)}`).join(' OR ')})`);
    }

    if (excludePrimaryTypes.length > 0) {
        for (const excludedType of excludePrimaryTypes) {
            clauses.push(`NOT primarytype:${escapeLuceneTerm(excludedType)}`);
        }
    }

    if (clauses.length === 0) {
        return '';
    }

    return clauses.join(' AND ');
}

/**
 * The search for a photographed sleeve. The AI guesses years, and MusicBrainz
 * only knows an album's first one, so a year can rank albums but not rule them
 * out. The same goes for artists that don't name anyone.
 */
function buildSleeveQuery(intent: SearchIntent): string {
    if (!intent.title?.trim()) return buildIndexedReleaseGroupQuery(intent);

    const { year, ...rest } = intent;
    const hasPlaceholder = !intent.artistId && isPlaceholderArtist(intent.artist ?? '');
    const query = buildIndexedReleaseGroupQuery(hasPlaceholder ? { ...rest, artist: undefined } : rest);

    const preferences = [
        buildIndexedReleaseGroupQuery({ year }),
        hasPlaceholder && isVariousArtists(intent.artist ?? '') ? 'artist:"Various Artists"' : '',
    ].filter(Boolean);
    // Matching a second time raises an album's score without excluding the rest.
    return [`(${query})`, ...preferences.map((preference) => `((${query}) AND ${preference})`)].join(' OR ');
}

function toNumber(value: number | string | undefined): number | undefined {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : undefined;
    }
    return undefined;
}

function toBoolean(value: boolean | string | undefined): boolean | undefined {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
        if (value.toLowerCase() === 'true') return true;
        if (value.toLowerCase() === 'false') return false;
    }
    return undefined;
}
