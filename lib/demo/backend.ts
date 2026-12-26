import type { ArtistSearchEntity, CaptureItem, LabelSearchEntity, ListeningLinks, RecordDetails, SearchIntent, SearchResultGroup, Song, VinylLook, VinylRecord } from '../../types';
import type { UserSettings } from '../../services/settingsService';

export type DemoGroup = Omit<SearchResultGroup, 'releaseGroupUrl' | 'thumbnailUrl'> & { artistId: string };

/** An edition without anything that can be worked out from its album. */
export interface DemoEdition {
  id: string;
  title?: string;
  artist?: string;
  date?: string;
  format?: string;
  country?: string;
  status?: string;
  edition?: string;
}

/** public/demo-data/albums/<album id>.json */
export interface DemoAlbumFile {
  availableFormats: string[];
  discogsMasterUrl?: string;
  listeningLinks?: ListeningLinks;
  releases: DemoEdition[];
  songs: Song[];
  /** Songs and label of the exact editions in the starting collection. */
  details: Record<string, RecordDetails>;
}

/** public/demo-data/catalog.json, written by server/scripts/buildDemoData.ts. */
export interface DemoCatalog {
  artists: ArtistSearchEntity[];
  /** Each artist's albums in the order their page lists them. */
  groups: DemoGroup[];
  labels: Array<LabelSearchEntity & { groupIds: string[] }>;
  similar: Record<string, Array<{ id: string; name: string }>>;
  /** The ids of a few of each artist's albums, the ones with the most editions first. */
  bestKnown: Record<string, string[]>;
  /** By artist id. */
  listeningLinks: Record<string, ListeningLinks>;
  collection: Array<{ releaseId: string; groupId: string; albumYear?: string; genres: string[]; vinyl?: VinylLook; dateAdded: number }>;
}

/** Everything a visitor can change. */
export interface DemoState {
  collection: VinylRecord[];
  settings: UserSettings;
  captures: CaptureItem[];
  /** Matches that can be undone, oldest first. Missing in a visit that began before they could be. */
  matches?: PastMatch[];
}

/** A match, as PastMatch in server/routes/collection.ts. Only one record is ever matched at a time here. */
interface PastMatch {
  /** The record it ended up in. */
  heirId: string;
  at: number;
  joined: boolean;
  before: VinylRecord;
  heirBefore: VinylRecord;
  heirAfter: VinylRecord;
}

export interface DemoBackendDeps {
  loadCatalog(): Promise<DemoCatalog>;
  loadAlbum(albumId: string): Promise<DemoAlbumFile>;
  /** A photo's fingerprint, from its address or bare base64. */
  hashPhoto(photo: string): Promise<string>;
  readState(): DemoState | null;
  saveState(state: DemoState): void;
  newId?(): string;
  now?(): number;
}

export type ApiHandler = (input: string, init?: RequestInit) => Promise<Response>;

/** Two photos of one sleeve differ by at most this many bits, as in server/photoMatch.ts. */
const PHOTO_MATCH_THRESHOLD = 15;

const artOf = (albumId: string) => `/demo-data/art/${albumId}.jpg`;
const albumPage = (albumId: string) => `https://musicbrainz.org/release-group/${albumId}`;
const photoUrl = (photo: string) => `data:image/jpeg;base64,${photo}`;

/** Text as it's compared in searches: no case, accents or punctuation. */
const plain = (text: string) =>
  text.normalize('NFKD').replace(/[\p{M}'’‘]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
const hasWords = (text: string, query: string) => {
  const words = plain(text).split(' ');
  return plain(query).split(' ').every((wanted) => words.some((word) => word.startsWith(wanted)));
};
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function differentBits(a: string, b: string): number {
  let bits = 0;
  for (let i = 0; i < a.length; i++) {
    for (let left = parseInt(a[i], 16) ^ parseInt(b[i], 16); left; left >>= 1) bits += left & 1;
  }
  return bits;
}

const toGroup = ({ artistId: _artistId, ...group }: DemoGroup): SearchResultGroup => ({
  ...group,
  releaseGroupUrl: albumPage(group.releaseGroupId),
  thumbnailUrl: artOf(group.releaseGroupId),
});

/** An edition as the real search returns it, and so as it's saved. */
function toRelease(edition: DemoEdition, group: DemoGroup): VinylRecord {
  const { id, title = group.title, artist = group.artist, date, status = 'Official' } = edition;
  return {
    id: `search-${id}`,
    artist,
    title,
    year: date?.slice(0, 4),
    releaseDate: date,
    genre: group.primaryType,
    format: edition.format,
    country: edition.country,
    releaseStatus: status,
    edition: edition.edition,
    musicBrainzId: id,
    releaseGroupId: group.releaseGroupId,
    releaseGroupTitle: group.title,
    releaseGroupUrl: albumPage(group.releaseGroupId),
    releaseUrl: `https://musicbrainz.org/release/${id}`,
    thumbnailUrl: artOf(group.releaseGroupId),
    coverUrl: artOf(group.releaseGroupId),
    dateAdded: 0,
  };
}

interface PageRequest {
  query?: string;
  page?: number;
  pageSize?: number;
}

function pageOf<T>(items: T[], { query = '', page = 1, pageSize = 10 }: PageRequest) {
  const start = (page - 1) * pageSize;
  return { query, page, pageSize, total: items.length, hasMore: start + pageSize < items.length, items: items.slice(start, start + pageSize) };
}

function searchGroups(catalog: DemoCatalog, query: string | undefined, intent: SearchIntent | undefined): DemoGroup[] {
  if (!intent) {
    const wanted = plain(query ?? '');
    const found = catalog.groups.filter(({ artist, title }) => hasWords(`${artist} ${title}`, wanted));
    // An album called exactly that goes above everything else by, or named like, it.
    return found.sort((a, b) => Number(plain(b.title) === wanted) - Number(plain(a.title) === wanted));
  }
  const { artistId, artist, title, year, labelId, label, primaryTypes = [], excludePrimaryTypes = [] } = intent;
  // As on the real server, a label's name only counts when nothing else was asked for.
  const labelName = artistId || artist || title || year || labelId ? undefined : label;
  const onLabels =
    (labelId || labelName) &&
    new Set(catalog.labels.filter(({ id, name }) => (labelId ? id === labelId : hasWords(name, labelName!))).flatMap(({ groupIds }) => groupIds));
  const isType = (types: string[], type = '') => types.some((wanted) => sameName(wanted, type));
  return catalog.groups.filter(
    (group) =>
      (artistId ? group.artistId === artistId : !artist || hasWords(group.artist, artist)) &&
      (!title || hasWords(group.title, title)) &&
      (!year || group.firstReleaseDate?.startsWith(year.slice(0, 4))) &&
      (!onLabels || onLabels.has(group.releaseGroupId)) &&
      (primaryTypes.length === 0 || isType(primaryTypes, group.primaryType)) &&
      !isType(excludePrimaryTypes, group.primaryType),
  );
}

type Handler = (params: string[], body: any) => unknown;

/** Thrown to answer with an error. */
class Refused extends Error {
  constructor(readonly status: number, message: string, readonly details: object = {}) {
    super(message);
  }
}

/**
 * Stands in for the server during the demo. It answers the same requests as
 * server/routes, from files collected in advance, and keeps a visitor's
 * changes in their own browser. A route it doesn't know is an error, never a
 * request to the real server.
 */
export function createDemoBackend(deps: DemoBackendDeps): ApiHandler {
  const { newId = () => crypto.randomUUID(), now = Date.now } = deps;

  let loading: Promise<{ catalog: DemoCatalog; state: DemoState }> | undefined;
  const load = () =>
    (loading ??= start().catch((err) => {
      loading = undefined;
      throw err;
    }));

  async function start() {
    const catalog = await deps.loadCatalog();
    const saved = deps.readState();
    if (saved) return { catalog, state: saved };
    const collection = await Promise.all(
      catalog.collection.map(async ({ releaseId, groupId, ...copy }): Promise<VinylRecord> => {
        const group = catalog.groups.find(({ releaseGroupId }) => releaseGroupId === groupId)!;
        const edition = (await deps.loadAlbum(groupId)).releases.find(({ id }) => id === releaseId)!;
        return { ...toRelease(edition, group), ...copy, id: `demo-${releaseId}`, coverSource: 'musicbrainz' };
      }),
    );
    const settings: UserSettings = { cardSize: 'M', preferredFormat: null, preferredRegion: null, shelf: null };
    return { catalog, state: { collection, settings, captures: [] } };
  }

  const hashes = new Map<string, Promise<string>>();
  const hashOf = (photo: string) => {
    const known = hashes.get(photo) ?? deps.hashPhoto(photo);
    hashes.set(photo, known);
    return known;
  };

  /** The owned record that looks most like a photo, if any is close enough. */
  async function ownedSleeve(photo: string, collection: VinylRecord[]): Promise<VinylRecord | undefined> {
    const wanted = await deps.hashPhoto(photo).catch(() => {
      throw new Refused(400, 'Could not process image');
    });
    const compared = await Promise.all(
      collection.map(async (record) => {
        const pictures = [record.coverUrl, record.thumbnailUrl].filter((url): url is string => Boolean(url));
        const bits = await Promise.all(pictures.map((url) => hashOf(url).then((hash) => differentBits(wanted, hash), () => Infinity)));
        return { record, bits: Math.min(...bits) };
      }),
    );
    const [closest] = compared.sort((a, b) => a.bits - b.bits);
    return closest && closest.bits <= PHOTO_MATCH_THRESHOLD ? closest.record : undefined;
  }

  function routes(catalog: DemoCatalog, state: DemoState): Array<[method: string, path: RegExp, handler: Handler]> {
    const matches = (state.matches ??= []);
    const find = (id: string) => {
      const record = state.collection.find((owned) => owned.id === id);
      if (!record) throw new Refused(404, 'Record not found');
      return record;
    };
    const change = (id: string, changes: Partial<VinylRecord>) => ({ record: withMatch(Object.assign(find(id), changes)) });
    const albumYear = (albumId: string) =>
      catalog.groups.find(({ releaseGroupId }) => releaseGroupId === albumId)?.firstReleaseDate?.slice(0, 4);
    const isDuplicate = ({ musicBrainzId, artist, title }: VinylRecord) =>
      state.collection.some((owned) =>
        musicBrainzId
          ? owned.musicBrainzId === musicBrainzId
          : !owned.musicBrainzId && sameName(owned.artist, artist) && sameName(owned.title, title),
      );
    const add = (record: VinylRecord) => {
      if (isDuplicate(record)) return false;
      state.collection.push({ coverSource: 'musicbrainz', ...record });
      return true;
    };
    const ownedOf = (albumId: string, artist: string, title: string) =>
      state.collection.filter((record) =>
        record.releaseGroupId ? record.releaseGroupId === albumId : sameName(record.artist, artist) && sameName(record.title, title),
      );
    const withoutEdition = (albumId: string, artist: string, title: string, releaseDate?: string): VinylRecord => ({
      id: newId(),
      artist,
      title,
      year: releaseDate?.slice(0, 4),
      albumYear: albumYear(albumId),
      releaseDate,
      releaseGroupId: albumId,
      releaseGroupTitle: title,
      releaseGroupUrl: albumPage(albumId),
      coverUrl: artOf(albumId),
      coverSource: 'musicbrainz',
      dateAdded: now(),
    });

    /** What the visitor gave an album outlives the record it was attached to. */
    const passOn = (record: VinylRecord, heir: VinylRecord) => {
      heir.dateAdded = Math.min(heir.dateAdded, record.dateAdded);
      if (record.coverSource === 'user' && heir.coverSource !== 'user') {
        Object.assign(heir, { coverUrl: record.coverUrl, thumbnailUrl: record.thumbnailUrl, coverSource: 'user' });
      }
      for (const match of matches) if (match.heirId === record.id) match.heirId = heir.id;
    };

    /** A record as it's sent, with the latest match that ended up in it. */
    const withMatch = (record: VinylRecord): VinylRecord => {
      const match = matches.filter(({ heirId }) => heirId === record.id).at(-1);
      return match ? { ...record, matchedFrom: { artist: match.before.artist, title: match.before.title, at: match.at, joined: match.joined } } : record;
    };

    /** As PUT /api/collection/albums/:id: these become the owned editions, reusing the records already there. */
    const saveAlbum: Handler = ([albumId], { artist, title, editions, releaseDate, photo, coverSource, vinyl }) => {
      const owned = ownedOf(albumId, artist, title).sort((a, b) => a.dateAdded - b.dateAdded);
      const isPhotoCover = photo && coverSource !== 'musicbrainz' && owned.length === 0;
      const ownPhoto: Partial<VinylRecord> = isPhotoCover ? { coverUrl: photoUrl(photo), coverSource: 'user' } : {};
      if (editions.length === 0) {
        if (owned.length > 0) throw new Refused(400, 'at least one edition is required for an album you own');
        const record = { ...withoutEdition(albumId, artist, title, releaseDate), ...ownPhoto, vinyl: vinyl ?? undefined };
        state.collection.push(record);
        return { records: [record] };
      }

      const chosen = editions as VinylRecord[];
      const kept = owned.filter((record) => chosen.some(({ musicBrainzId }) => musicBrainzId === record.musicBrainzId));
      const dropped = owned.filter((record) => !kept.includes(record));
      const records = [...kept];
      for (const { id: _id, dateAdded: _date, notes: _notes, ...edition } of chosen) {
        if (kept.some(({ musicBrainzId }) => musicBrainzId === edition.musicBrainzId)) continue;
        const replaced = dropped.shift();
        if (replaced) {
          const isOwnCover = replaced.coverSource === 'user';
          Object.assign(replaced, {
            ...edition,
            releaseGroupId: albumId,
            coverSource: replaced.coverSource,
            coverUrl: isOwnCover ? replaced.coverUrl : edition.coverUrl,
            thumbnailUrl: isOwnCover ? replaced.thumbnailUrl : edition.thumbnailUrl,
            // A different pressing doesn't look like the last one.
            vinyl: vinyl === undefined && !replaced.musicBrainzId ? replaced.vinyl : (vinyl ?? undefined),
          });
          records.push(replaced);
        } else {
          const record: VinylRecord = {
            ...edition,
            id: newId(),
            releaseGroupId: albumId,
            albumYear: albumYear(albumId),
            genres: owned[0]?.genres,
            coverSource: 'musicbrainz',
            dateAdded: now(),
            vinyl: vinyl ?? undefined,
            ...(records.length === 0 && ownPhoto),
          };
          state.collection.push(record);
          records.push(record);
        }
      }

      for (const record of dropped) passOn(record, records[0]);
      state.collection = state.collection.filter((record) => !dropped.includes(record));
      return { records };
    };

    /** As POST /api/collection/unmatched. */
    const saveUnmatched: Handler = (_params, { artist, title, photo, vinyl }) => {
      const existing = state.collection.find(
        (owned) => sameName(owned.artist, artist) && [owned.title, owned.releaseGroupTitle ?? ''].some((name) => sameName(name, title)),
      );
      if (existing) throw new Refused(409, 'Album already in collection', { record: existing });
      const record: VinylRecord = {
        id: newId(),
        artist: artist.trim(),
        title: title.trim(),
        dateAdded: now(),
        vinyl: vinyl ?? undefined,
        ...(photo ? { coverUrl: photoUrl(photo), coverSource: 'user' } : { coverSource: 'musicbrainz' }),
      };
      state.collection.push(record);
      return { record };
    };

    /** As POST /api/collection/:id/match, for the one record a visitor can have saved unmatched. */
    const matchAlbum: Handler = ([id], { releaseGroupId, artist, title, releaseDate }) => {
      const unmatched = find(id);
      if (unmatched.releaseGroupId) throw new Refused(409, 'Album is already matched');
      const owned = state.collection.filter((record) => record.releaseGroupId === releaseGroupId);
      const isOwnCover = unmatched.coverSource === 'user';
      const remember = (heir: VinylRecord, change: () => void) => {
        const [before, heirBefore] = [{ ...unmatched }, { ...heir }];
        change();
        matches.push({ heirId: heir.id, at: now(), joined: owned.length > 0, before, heirBefore, heirAfter: { ...heir } });
      };
      if (owned.length > 0) {
        remember(owned[0], () => passOn(unmatched, owned[0]));
        state.collection = state.collection.filter((record) => record !== unmatched);
        return { records: owned };
      }
      const { id: _id, dateAdded: _date, coverUrl, coverSource: _source, ...album } = withoutEdition(releaseGroupId, artist, title, releaseDate);
      remember(unmatched, () => Object.assign(unmatched, album, !isOwnCover && { coverUrl }));
      return { records: [unmatched] };
    };

    /** As POST /api/collection/:id/unmatch. */
    const unmatchAlbum: Handler = ([id]) => {
      const { releaseGroupId } = find(id);
      if (!releaseGroupId) throw new Refused(409, 'Album is not matched');
      const records = state.collection.filter((record) => record.releaseGroupId === releaseGroupId);
      const match = matches.filter(({ heirId }) => records.some((record) => record.id === heirId)).at(-1);
      if (match) matches.splice(matches.indexOf(match), 1);

      let unmatched: VinylRecord;
      if (match?.joined) {
        const { heirBefore, heirAfter } = match;
        const heir = find(match.heirId);
        if (heir.dateAdded === heirAfter.dateAdded) heir.dateAdded = heirBefore.dateAdded;
        if (heirBefore.coverUrl !== heirAfter.coverUrl && heir.coverUrl === heirAfter.coverUrl) {
          const { coverUrl, thumbnailUrl, coverSource } = heirBefore;
          Object.assign(heir, { coverUrl, thumbnailUrl, coverSource });
        }
        unmatched = match.before;
        state.collection.push(unmatched);
      } else {
        const own = records.find(({ coverSource }) => coverSource === 'user');
        const [{ id: firstId, artist, title, releaseGroupTitle, vinyl }] = records;
        unmatched = {
          id: firstId,
          artist: match?.before.artist ?? artist,
          title: match?.before.title ?? releaseGroupTitle ?? title,
          dateAdded: Math.min(...records.map(({ dateAdded }) => dateAdded)),
          vinyl,
          ...(own ? { coverUrl: own.coverUrl, coverSource: 'user' } : { coverSource: 'musicbrainz' }),
        };
        state.collection = [...state.collection.filter((record) => !records.includes(record)), unmatched];
      }
      const isTaken = state.collection.some((record) => record !== unmatched && sameName(record.artist, unmatched.artist) && sameName(record.title, unmatched.title));
      if (isTaken) unmatched.title += ' (unmatched)';
      return { records: [unmatched] };
    };

    const findCapture = (id: string) => {
      const item = state.captures.find((capture) => capture.id === id);
      if (!item) throw new Refused(404, 'Photo not found');
      return item;
    };

    const addCaptures: Handler = (_params, { ids }) => {
      const result = { added: [] as string[], alreadyOwned: [] as string[], skipped: [] as string[] };
      for (const id of new Set<string>(ids)) {
        const item = state.captures.find((capture) => capture.id === id);
        if (item?.status !== 'ready' || !item.chosenGroup) {
          result.skipped.push(id);
          continue;
        }
        const { releaseGroupId, artist, title, firstReleaseDate } = item.chosenGroup;
        if (ownedOf(releaseGroupId, artist, title).length > 0) {
          result.alreadyOwned.push(id);
        } else {
          state.collection.push({ ...withoutEdition(releaseGroupId, artist, title, firstReleaseDate), thumbnailUrl: item.photoUrl });
          result.added.push(id);
        }
        state.captures = state.captures.filter((capture) => capture !== item);
      }
      return result;
    };

    return [
      ['GET', /^\/api\/collection$/, () => state.collection.map(withMatch).sort((a, b) => b.dateAdded - a.dateAdded)],
      ['POST', /^\/api\/collection$/, (_params, record) => {
        if (!add(record)) throw new Refused(409, 'Record already in collection');
        return { success: true };
      }],
      ['DELETE', /^\/api\/collection$/, () => {
        state.collection = [];
        return { success: true };
      }],
      ['POST', /^\/api\/collection\/import$/, (_params, { records }) => {
        const added = (records as VinylRecord[]).filter(add).length;
        return { added, duplicates: records.length - added };
      }],
      ['PUT', /^\/api\/collection\/albums\/([^/]+)$/, saveAlbum],
      ['POST', /^\/api\/collection\/unmatched$/, saveUnmatched],
      ['POST', /^\/api\/collection\/([^/]+)\/match$/, matchAlbum],
      ['POST', /^\/api\/collection\/([^/]+)\/unmatch$/, unmatchAlbum],
      ['DELETE', /^\/api\/collection\/([^/]+)$/, ([id]) => {
        state.collection = state.collection.filter((record) => record.id !== id);
        return { success: true };
      }],
      ['PATCH', /^\/api\/collection\/([^/]+)\/vinyl$/, ([id], { vinyl }) => change(id, { vinyl: vinyl ?? undefined })],
      ['PATCH', /^\/api\/collection\/([^/]+)\/date-added$/, ([id], { dateAdded }) => change(id, { dateAdded })],
      ['PATCH', /^\/api\/collection\/([^/]+)\/cover$/, ([id], { photo }) => {
        const { releaseGroupId } = find(id);
        const official = releaseGroupId && artOf(releaseGroupId);
        return photo
          ? change(id, { coverUrl: photoUrl(photo), thumbnailUrl: photoUrl(photo), coverSource: 'user' })
          : change(id, { coverUrl: official, thumbnailUrl: official, coverSource: 'musicbrainz' });
      }],

      ['GET', /^\/api\/records\/([^/]+)\/details$/, async ([id]) => {
        const { releaseGroupId, musicBrainzId = '' } = find(id);
        if (!releaseGroupId) return { songs: [] };
        const { details, songs } = await deps.loadAlbum(releaseGroupId);
        return details[musicBrainzId] ?? { songs };
      }],

      ['GET', /^\/api\/settings$/, () => state.settings],
      ['PUT', /^\/api\/settings$/, (_params, update) => Object.assign(state.settings, update)],
      ['GET', /^\/api\/features$/, () => ({ liveLookup: false })],

      ['POST', /^\/api\/search\/groups$/, (_params, { query, intent, mode, ...page }) => {
        const { items, ...rest } = pageOf(searchGroups(catalog, query, mode === 'indexed' ? intent : undefined), { query, ...page });
        return { ...rest, isTotalExact: true, groups: items.map(toGroup) };
      }],
      ['GET', /^\/api\/search\/groups\/([^/]+)\/releases$/, async ([albumId]) => {
        const group = catalog.groups.find(({ releaseGroupId }) => releaseGroupId === albumId);
        if (!group) throw new Refused(404, 'Not in the demo');
        const { availableFormats, discogsMasterUrl, listeningLinks, releases } = await deps.loadAlbum(albumId);
        return { releaseGroupId: albumId, availableFormats, discogsMasterUrl, listeningLinks, releases: releases.map((edition) => toRelease(edition, group)) };
      }],
      ['POST', /^\/api\/search\/(artists|labels)$/, ([kind], request) => {
        const all: Array<ArtistSearchEntity | LabelSearchEntity> = kind === 'artists' ? catalog.artists : catalog.labels;
        const { items, ...rest } = pageOf(all.filter(({ name }) => hasWords(name, request.query)), request);
        return { ...rest, entities: items };
      }],
      ['GET', /^\/api\/owned-artists$/, () => {
        const owned = new Set(state.collection.map(({ releaseGroupId }) => releaseGroupId));
        const artists = catalog.artists
          .map(({ id, name }) => {
            const albums = searchGroups(catalog, undefined, { artistId: id, primaryTypes: ['album'] });
            const ownedIds = albums.map(({ releaseGroupId }) => releaseGroupId).filter((albumId) => owned.has(albumId));
            return { id, name, ownedIds, studioAlbums: albums.filter(({ secondaryTypes = [] }) => secondaryTypes.length === 0).map(toGroup) };
          })
          .filter(({ ownedIds }) => ownedIds.length > 0);
        return { artists, waiting: 0 };
      }],
      ['GET', /^\/api\/artists\/of-album\/([^/]+)$/, ([albumId]) => {
        const group = catalog.groups.find(({ releaseGroupId }) => releaseGroupId === albumId);
        return { artist: group ? { id: group.artistId, name: group.artist } : null };
      }],
      ['GET', /^\/api\/similar-albums\/([^/]+)$/, ([albumId]) => {
        const groupOf = (id: string) => catalog.groups.find(({ releaseGroupId }) => releaseGroupId === id);
        const similar = catalog.similar[groupOf(albumId)?.artistId ?? ''] ?? [];
        const artists = similar.map(({ id, name }) => ({
          id,
          name,
          albums: (catalog.bestKnown[id] ?? []).flatMap((best) => groupOf(best) ?? []).map(toGroup),
        }));
        return { artists: artists.filter(({ albums }) => albums.length > 0) };
      }],
      ['GET', /^\/api\/artists\/([^/]+)\/listening-links$/, ([id]) => ({ listeningLinks: catalog.listeningLinks[id] ?? {} })],
      ['GET', /^\/api\/artists\/([^/]+)\/similar$/, ([id]) => ({ artists: catalog.similar[id] ?? [] })],

      ['POST', /^\/api\/scan$/, async (_params, { base64Image, skipOwnedCheck }) => {
        const record = await ownedSleeve(base64Image, state.collection);
        return record && !skipOwnedCheck ? { matched: true, record } : { matched: false, limitReached: true };
      }],
      ['POST', /^\/api\/cover-matches$/, () => ({ matches: [] })],
      ['POST', /^\/api\/cover-matches\/wider$/, () => ({ groups: [] })],
      ['GET', /^\/api\/scan\/quota$/, () => ({ used: 0, limit: 0, remaining: 0, canReset: false })],
      // Only photos an AI has looked at are kept there, so the demo never has any.
      ['GET', /^\/api\/scan-history$/, () => ({ entries: [] })],

      ['GET', /^\/api\/captures$/, () => ({ items: state.captures, isRunning: false })],
      ['POST', /^\/api\/captures$/, async (_params, { id, photo }) => {
        const existing = () => state.captures.find((capture) => capture.id === id);
        if (existing()) return existing();
        const owned = await ownedSleeve(photo, state.collection);
        const item: CaptureItem = {
          id,
          photoUrl: photoUrl(photo),
          createdAt: now(),
          status: owned ? 'possibly_owned' : 'unrecognised',
          guesses: [],
          matchedGroups: [],
          chosenGroup: null,
          possibleOwnedId: owned?.id ?? null,
          error: null,
        };
        state.captures.push(item);
        return item;
      }],
      ['POST', /^\/api\/captures\/add$/, addCaptures],
      ['PATCH', /^\/api\/captures\/([^/]+)$/, ([id], { action, group }) =>
        Object.assign(
          findCapture(id),
          action === 'choose'
            ? { status: 'ready', chosenGroup: group, possibleOwnedId: null }
            : { status: 'unrecognised', possibleOwnedId: null },
        )],
      ['DELETE', /^\/api\/captures\/([^/]+)$/, ([id]) => {
        state.captures = state.captures.filter((capture) => capture.id !== id);
        return { success: true };
      }],
    ];
  }

  return async (url, { method = 'GET', body } = {}) => {
    try {
      const { catalog, state } = await load();
      for (const [verb, path, handler] of routes(catalog, state)) {
        const match = verb === method ? path.exec(url) : null;
        if (!match) continue;
        const answer = await handler(match.slice(1).map(decodeURIComponent), body ? JSON.parse(String(body)) : {});
        if (method !== 'GET') deps.saveState(state);
        return Response.json(answer);
      }
      return Response.json({ error: 'Not in the demo' }, { status: 404 });
    } catch (err) {
      if (err instanceof Refused) return Response.json({ error: err.message, ...err.details }, { status: err.status });
      return Response.json({ error: 'The demo could not load. Check your connection.' }, { status: 502 });
    }
  };
}
