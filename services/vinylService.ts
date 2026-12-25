import { apiFetch } from '../lib/apiFetch';
import { isDemo } from '../lib/demo/isDemo';
import {
  ArtistSearchEntity,
  LabelSearchEntity,
  ScanHistoryCreatePayload,
  ScanHistoryEntry,
  ScanProgress,
  ScanQuota,
  ScanResponse,
  SearchEntityPage,
  SearchGroupReleases,
  SearchIntent,
  SearchMode,
  SearchResultGroup,
  SearchResultPage,
  VinylRecord,
} from '../types';

export type DiscoverSearchType = 'title' | 'artist' | 'label';

export interface ReleaseGroupSearchRequest {
  query?: string;
  mode?: SearchMode;
  intent?: SearchIntent;
  /** Look for similar albums when nothing matches. Only for structured searches, and only page 1. */
  loosen?: boolean;
  page?: number;
  pageSize?: number;
}

export interface SearchEntityRequest {
  query: string;
  page?: number;
  pageSize?: number;
}

const CACHE_PREFIX = 'sleevesnap:search:v5:';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const memoryCache = new Map<string, { expiresAt: number; value: unknown }>();

function getCacheKey(key: string): string {
  return `${CACHE_PREFIX}${key}`;
}

function getCached<T>(key: string): T | undefined {
  // The demo only knows some albums, so its results mustn't be shown to the same person once they sign in, or the other way round.
  if (isDemo) return undefined;
  const cacheKey = getCacheKey(key);
  const now = Date.now();

  const inMemory = memoryCache.get(cacheKey);
  if (inMemory) {
    if (inMemory.expiresAt > now) {
      return inMemory.value as T;
    }
    memoryCache.delete(cacheKey);
  }

  if (typeof window === 'undefined') {
    return undefined;
  }

  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { expiresAt: number; value: T };
    if (parsed.expiresAt <= now) {
      window.localStorage.removeItem(cacheKey);
      return undefined;
    }
    memoryCache.set(cacheKey, { expiresAt: parsed.expiresAt, value: parsed.value });
    return parsed.value;
  } catch {
    return undefined;
  }
}

function setCached<T>(key: string, value: T, ttl = CACHE_TTL_MS): void {
  if (isDemo) return;
  const cacheKey = getCacheKey(key);
  const payload = {
    expiresAt: Date.now() + ttl,
    value,
  };

  memoryCache.set(cacheKey, payload);

  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors.
  }
}

/**
 * Sends a base64-encoded JPEG to the server-side scan endpoint, which
 * checks the image against the user's collection using a local perceptual
 * hashing algorithm (dHash).
 *
 * `onProgress` hears about each later step as it starts.
 *
 * Returns `{ matched: true, record }` when a collection item matches, or
 * `{ matched: false }` when no match is found and the user should be asked
 * to search manually.
 */
export const scanImage = async (
  base64Image: string,
  onProgress: (progress: ScanProgress) => void = () => {},
  /** Set when the user has said the owned album it was matched to is wrong. */
  skipOwnedCheck = false,
): Promise<ScanResponse> => {
  const res = await apiFetch('/api/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json' },
    body: JSON.stringify({ base64Image, skipOwnedCheck }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? 'Failed to scan image.');
  }

  // The demo answers in one go.
  if (!res.body || !res.headers.get('content-type')?.includes('text/event-stream')) return res.json();
  return readScanEvents(res.body, onProgress);
};

type ScanEvent = { progress: ScanProgress } | { result: ScanResponse };

/** Reads the scan's events by hand, because EventSource can't send a photo or a sign-in token. */
async function readScanEvents(
  body: ReadableStream<Uint8Array>,
  onProgress: (progress: ScanProgress) => void,
): Promise<ScanResponse> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let unread = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) throw new Error('The connection dropped before the scan finished. Please try again.');
    const events = (unread + decoder.decode(value, { stream: true })).split('\n\n');
    unread = events.pop() ?? '';
    for (const text of events) {
      const event = JSON.parse(text.slice('data: '.length)) as ScanEvent;
      if ('result' in event) return event.result;
      onProgress(event.progress);
    }
  }
}

/** A photo of a sleeve: bare base64, or the user's own photo of a record they own. */
export type SleevePhoto = { photo: string } | { recordId: string };

async function postCoverMatches<T>(path: string, body: object): Promise<T> {
  const res = await apiFetch(`/api/cover-matches${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Comparing covers failed (${res.status})`);
  return res.json();
}

/** The ids of the albums whose cover looks like the photo. */
export const compareCovers = async (sleeve: SleevePhoto, releaseGroupIds: string[]): Promise<string[]> =>
  (await postCoverMatches<{ matches: string[] }>('', { ...sleeve, releaseGroupIds })).matches;

/** Searches less and less specifically for albums whose cover looks like the photo. `seen` were compared already. */
export const findAlbumsByCover = async (sleeve: SleevePhoto, intent: SearchIntent, seen: string[]): Promise<SearchResultGroup[]> =>
  (await postCoverMatches<{ groups: SearchResultGroup[] }>('/wider', { ...sleeve, intent, seen })).groups;

/** Reads the user's remaining daily AI-scan allowance — never triggers a scan itself. */
export const getScanQuota = async (): Promise<ScanQuota> => {
  const res = await apiFetch('/api/scan/quota');
  if (!res.ok) {
    throw new Error(`Failed to load scan quota (${res.status})`);
  }
  return res.json();
};

/** Admins only: clears the caller's own AI-scan usage for today. */
export const resetScanQuota = async (): Promise<ScanQuota> => {
  const res = await apiFetch('/api/scan/quota/reset', { method: 'POST' });
  if (!res.ok) {
    throw new Error(`Failed to reset scan quota (${res.status})`);
  }
  return res.json();
};

/**
 * Queries the server-side search endpoint, which uses MusicBrainz to find
 * vinyl records matching the given query string.
 */
export const searchVinylDatabase = async (
  query: string,
  includeOtherFormats = false,
): Promise<VinylRecord[]> => {
  const res = await apiFetch('/api/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, includeOtherFormats }),
  });

  if (!res.ok) return [];
  return res.json();
};

/**
 * Queries paginated release-group search results for Discover Vinyl. The
 * server returns every matching release-group unfiltered, enriched with its
 * real formats — Vinyl/CD/etc. filtering is applied client-side (see
 * musicbrainz-data-model.md), so it plays no part in this request or its
 * cache key.
 */
export const searchVinylReleaseGroups = async (
  queryOrRequest: string | ReleaseGroupSearchRequest,
  page = 1,
  pageSize = 10,
): Promise<SearchResultPage> => {
  const request: ReleaseGroupSearchRequest =
    typeof queryOrRequest === 'string'
      ? { query: queryOrRequest, page, pageSize }
      : {
        ...queryOrRequest,
        page: queryOrRequest.page ?? page,
        pageSize: queryOrRequest.pageSize ?? pageSize,
      };

  const requestIdentity = {
    query: request.query?.trim().toLowerCase() ?? '',
    mode: request.mode ?? 'simple',
    intent: {
      title: request.intent?.title?.trim().toLowerCase() ?? '',
      artist: request.intent?.artist?.trim().toLowerCase() ?? '',
      artistId: request.intent?.artistId?.trim().toLowerCase() ?? '',
      year: request.intent?.year?.trim() ?? '',
      label: request.intent?.label?.trim().toLowerCase() ?? '',
      labelId: request.intent?.labelId?.trim().toLowerCase() ?? '',
      format: request.intent?.format?.trim().toLowerCase() ?? '',
      country: request.intent?.country?.trim().toLowerCase() ?? '',
      discographyBrowse: request.intent?.discographyBrowse ?? false,
      primaryTypes: (request.intent?.primaryTypes ?? [])
        .map((value) => value.trim().toLowerCase())
        .filter((value) => value.length > 0),
      excludePrimaryTypes: (request.intent?.excludePrimaryTypes ?? [])
        .map((value) => value.trim().toLowerCase())
        .filter((value) => value.length > 0),
    },
    ...(request.loosen && { loosen: true }),
    page: request.page,
    pageSize: request.pageSize,
  };

  const cacheKey = `groups:${JSON.stringify(requestIdentity)}`;
  const cached = getCached<SearchResultPage>(cacheKey);
  if (cached) {
    return cached;
  }

  const res = await apiFetch('/api/search/groups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });

  if (!res.ok) {
    // Surface failures distinctly rather than faking a valid "no results"
    // page — a caller silently treating a 502/timeout as "0 results found"
    // is indistinguishable from a genuine empty search, which is exactly
    // what made an earlier transient backend outage look like a pagination
    // bug instead of a network error.
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Search failed (${res.status})`);
  }

  const result = (await res.json()) as SearchResultPage;

  // Only cache confirmed-useful (non-empty) results. Caching a miss for 6
  // hours means retyping the exact same partial query later — very common
  // while iteratively narrowing a search — replays a stale "no results"
  // instead of giving the (fast, cheap) MusicBrainz query another chance.
  // Real example: "songs for the de" legitimately returns 0 matches, but
  // that shouldn't be remembered as gospel for the rest of the session.
  if (result.groups.length > 0) {
    setCached(cacheKey, result);
  }

  return result;
};

/**
 * Gets all releases for a release group (cached), used when expanding groups.
 */
export const getReleaseGroupReleases = async (
  releaseGroupId: string,
): Promise<SearchGroupReleases> => {
  const cacheKey = `group:${releaseGroupId}:releases`;
  const cached = getCached<SearchGroupReleases>(cacheKey);
  if (cached) {
    return cached;
  }

  const res = await apiFetch(`/api/search/groups/${encodeURIComponent(releaseGroupId)}/releases`);
  if (!res.ok) {
    return {
      releaseGroupId,
      availableFormats: [],
      releases: [],
    };
  }

  const result = (await res.json()) as SearchGroupReleases;
  setCached(cacheKey, result);
  return result;
};

export const searchArtistEntities = async (
  request: SearchEntityRequest,
): Promise<SearchEntityPage<ArtistSearchEntity>> => {
  const payload: SearchEntityRequest = {
    query: request.query,
    page: request.page ?? 1,
    pageSize: request.pageSize ?? 10,
  };

  const cacheKey = `artists:${JSON.stringify({
    query: payload.query.trim().toLowerCase(),
    page: payload.page,
    pageSize: payload.pageSize,
  })}`;
  const cached = getCached<SearchEntityPage<ArtistSearchEntity>>(cacheKey);
  if (cached) {
    return cached;
  }

  const res = await apiFetch('/api/search/artists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Artist search failed (${res.status})`);
  }

  const result = (await res.json()) as SearchEntityPage<ArtistSearchEntity>;
  if (result.entities.length > 0) {
    setCached(cacheKey, result);
  }

  return result;
};

export const searchLabelEntities = async (
  request: SearchEntityRequest,
): Promise<SearchEntityPage<LabelSearchEntity>> => {
  const payload: SearchEntityRequest = {
    query: request.query,
    page: request.page ?? 1,
    pageSize: request.pageSize ?? 10,
  };

  const cacheKey = `labels:${JSON.stringify({
    query: payload.query.trim().toLowerCase(),
    page: payload.page,
    pageSize: payload.pageSize,
  })}`;
  const cached = getCached<SearchEntityPage<LabelSearchEntity>>(cacheKey);
  if (cached) {
    return cached;
  }

  const res = await apiFetch('/api/search/labels', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Label search failed (${res.status})`);
  }

  const result = (await res.json()) as SearchEntityPage<LabelSearchEntity>;
  if (result.entities.length > 0) {
    setCached(cacheKey, result);
  }

  return result;
};

/**
 * Persists a fresh AI-assisted scan (captured photo + raw vision guesses) so
 * it can be revisited later without spending more vision-API budget.
 */
export const createScanHistoryEntry = async (payload: ScanHistoryCreatePayload): Promise<ScanHistoryEntry> => {
  const res = await apiFetch('/api/scan-history', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Failed to save scan history.');
  }

  return res.json();
};

/** Appends a search run against a saved scan, so its exact results can be revisited too. */
export const appendScanHistorySearch = async (
  id: string,
  intent: SearchIntent,
  resultGroups: SearchResultGroup[],
  isLoose: boolean,
): Promise<ScanHistoryEntry> => {
  const res = await apiFetch(`/api/scan-history/${encodeURIComponent(id)}/searches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ intent, resultGroups, isLoose }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Failed to save search to scan history.');
  }

  return res.json();
};

/** Lists saved AI-assisted scans, newest first. */
export const listScanHistory = async (): Promise<ScanHistoryEntry[]> => {
  const res = await apiFetch('/api/scan-history');
  if (!res.ok) {
    throw new Error(`Failed to load scan history (${res.status})`);
  }
  const data = (await res.json()) as { entries: ScanHistoryEntry[] };
  return data.entries;
};

/** Fetches a single saved scan (full search history included). */
export const getScanHistoryEntry = async (id: string): Promise<ScanHistoryEntry> => {
  const res = await apiFetch(`/api/scan-history/${encodeURIComponent(id)}`);
  if (!res.ok) {
    throw new Error(`Failed to load scan history entry (${res.status})`);
  }
  return res.json();
};

/** Deletes a saved scan and its stored photo. */
export const deleteScanHistoryEntry = async (id: string): Promise<void> => {
  const res = await apiFetch(`/api/scan-history/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) {
    throw new Error(`Failed to delete scan history entry (${res.status})`);
  }
};

// ---------------------------------------------------------------------------
// Legacy export kept for backwards compatibility
// ---------------------------------------------------------------------------

/** @deprecated Use scanImage() instead */
export const identifyVinylsFromImage = async (base64Image: string) => {
  const result = await scanImage(base64Image);
  if (result.matched) {
    return [{ artist: result.record.artist, title: result.record.title, year: result.record.year, genre: result.record.genre, confidence: 1.0 }];
  }
  return [];
};

