/**
 * Collects everything the demo shows and writes it to public/demo-data, so
 * the demo never calls MusicBrainz, ListenBrainz or the Cover Art Archive.
 * Takes an hour or two, because MusicBrainz allows one request a second.
 * Only needed to change what's in the demo (see demoAlbums.ts).
 *
 * Usage: npm run build:demo-data
 */
import 'dotenv/config';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { initDb } from '../db.js';
import {
  compareDiscographyCandidates,
  createMusicBrainzCatalogGateway,
  fetchAllReleaseGroupCandidatesByArtistBrowse,
  fetchArtistListeningLinks,
  fetchMusicBrainz,
  fetchRecordDetails,
  fetchReleaseGroupGenres,
  type ArtistSearchEntity,
  type LabelSearchEntity,
  type SearchReleaseResult,
} from '../services/search/musicbrainzCatalogGateway.js';
import type { ListeningLinks } from '../services/search/listeningLinks.js';
import { toRecordDetails, type MusicBrainzReleaseDetails } from '../services/search/recordDetails.js';
import { createThumbnail } from '../services/thumbnail.js';
import { DEMO_ALBUMS, LEFT_OUT } from './demoAlbums.js';

const APP = process.env.MUSICBRAINZ_APP_NAME ?? 'sleevesnap';
const OUT = path.join(process.cwd(), 'public', 'demo-data');
const MAX_STUDIO_ALBUMS = 16;
const MAX_OTHER_ALBUMS = 3;
const MAX_SINGLES = 6;
const FIRST_ADDED = Date.UTC(2024, 0, 13, 11);
const LAST_ADDED = Date.UTC(2026, 10, 28, 15);

type Group = Awaited<ReturnType<typeof fetchAllReleaseGroupCandidatesByArtistBrowse>>[number];

const plain = (text: string) =>
  text.normalize('NFKD').replace(/[‘’“”"'‐[\]]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** Whether it could be one of the collection's albums, some of which are soundtracks (Purple Rain). */
const isMainAlbum = ({ primaryType, secondaryTypes }: Group) =>
  primaryType === 'Album' && (secondaryTypes ?? []).every((type) => type === 'Soundtrack');
const isVinyl = (release: SearchReleaseResult) => /vinyl/i.test(release.format ?? '');

/** MusicBrainz can be too busy for minutes at a time, which is worth waiting out here. */
async function patiently<T>(ask: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ask();
    } catch (err) {
      if (attempt === 10) throw err;
      await new Promise((resolve) => setTimeout(resolve, 20_000));
    }
  }
}

/**
 * ListenBrainz blocks callers that don't say who they are, so it's only asked
 * when LISTENBRAINZ_USER_AGENT is set, e.g. "app/1.0 ( contact-url )". Without
 * it, albums aren't ranked by plays and nobody has similar artists.
 */
async function askListenBrainz<T>(url: string): Promise<T | null> {
  const userAgent = process.env.LISTENBRAINZ_USER_AGENT;
  if (!userAgent) return null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': userAgent }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (res?.status === 404) return null;
    if (res?.ok) return (await res.json()) as T;
    await new Promise((resolve) => setTimeout(resolve, 2_000 * (attempt + 1)));
  }
  return null;
}

/** How often people play each of an artist's albums and singles. */
async function playCounts(artistId: string): Promise<Map<string, number>> {
  const found = await askListenBrainz<Array<{ release_group_mbid: string; total_listen_count: number }>>(
    `https://api.listenbrainz.org/1/popularity/top-release-groups-for-artist/${artistId}`,
  );
  return new Map((found ?? []).map((group) => [group.release_group_mbid, group.total_listen_count]));
}

async function saveCover(groupId: string, size: 250 | 500): Promise<boolean> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`https://coverartarchive.org/release-group/${groupId}/front-${size}`, { signal: AbortSignal.timeout(30_000) });
      if (res.status === 404) return false;
      if (res.ok) {
        const image = await createThumbnail(Buffer.from(await res.arrayBuffer()), size, size === 500 ? 78 : 70);
        await writeFile(path.join(OUT, 'art', `${groupId}.jpg`), image);
        return true;
      }
    } catch {
      // Try again.
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000 * (attempt + 1)));
  }
  return false;
}

/** The parts of an edition that can't be worked out from its album. */
const slim = (release: SearchReleaseResult, group: Group) => ({
  id: release.musicBrainzId,
  title: release.title === group.title ? undefined : release.title,
  artist: release.artist === group.artist ? undefined : release.artist,
  date: release.releaseDate || undefined,
  format: release.format,
  country: release.country ?? undefined,
  status: release.releaseStatus === 'Official' ? undefined : (release.releaseStatus ?? 'Unknown'),
  edition: release.edition || undefined,
});

initDb();
await rm(OUT, { recursive: true, force: true });
await mkdir(path.join(OUT, 'art'), { recursive: true });
await mkdir(path.join(OUT, 'albums'), { recursive: true });
const gateway = createMusicBrainzCatalogGateway(APP);

const notFound: string[] = [];
const artists: ArtistSearchEntity[] = [];
const groups: Array<Group & { artistId: string; hasArt: boolean }> = [];
for (const name of new Set(DEMO_ALBUMS.map(({ artist }) => artist))) {
  const { entities } = await patiently(() => gateway.searchArtists(name, 1, 10));
  const artist = entities.find((entity) => plain(entity.name) === plain(name));
  if (!artist) throw new Error(`No artist called ${name}`);
  artists.push(artist);

  const plays = await playCounts(artist.id);
  const inDemo = ({ title }: Group) => DEMO_ALBUMS.some((album) => album.artist === name && plain(album.title) === plain(title));
  const popular = (a: Group, b: Group) => Number(inDemo(b)) - Number(inDemo(a)) || (plays.get(b.releaseGroupId) ?? 0) - (plays.get(a.releaseGroupId) ?? 0);
  const all = (await patiently(() => fetchAllReleaseGroupCandidatesByArtistBrowse(artist.id, 'album|single|ep', APP))).filter(
    ({ title }) => !LEFT_OUT.some((pattern) => pattern.test(title)),
  );
  const albums = all.filter(({ primaryType }) => primaryType === 'Album').sort(popular);
  const isStudio = ({ secondaryTypes }: Group) => !secondaryTypes?.length;
  const picked = new Set([
    ...albums.filter(isStudio).slice(0, MAX_STUDIO_ALBUMS),
    ...albums.filter((group) => !isStudio(group)).slice(0, MAX_OTHER_ALBUMS),
    ...all.filter(({ primaryType }) => primaryType !== 'Album').sort(popular).slice(0, MAX_SINGLES),
  ]);
  for (const { title } of DEMO_ALBUMS.filter((album) => album.artist === name)) {
    if (![...picked].some((group) => isMainAlbum(group) && plain(group.title) === plain(title))) notFound.push(`${name} - ${title}`);
  }
  for (const group of [...picked].sort(compareDiscographyCandidates)) {
    groups.push({ ...group, artistId: artist.id, hasArt: false });
  }
  console.log(`[demo] ${name}: ${picked.size} of ${all.length}`);
}

if (notFound.length > 0) throw new Error(`Not on MusicBrainz under these names: ${notFound.join('; ')}`);

const nameOf = new Map(artists.map(({ id, name }) => [id, plain(name)]));
const demoAlbumFor = (group: Group & { artistId: string }) =>
  isMainAlbum(group)
    ? DEMO_ALBUMS.find(({ artist, title }) => plain(title) === plain(group.title) && plain(artist) === nameOf.get(group.artistId))
    : undefined;

// Covers come from a different server, so they don't have to wait their turn.
const coversToGet = [...groups];
const getCovers = Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let group = coversToGet.shift(); group; group = coversToGet.shift()) {
      group.hasArt = await saveCover(group.releaseGroupId, demoAlbumFor(group) ? 500 : 250);
    }
  }),
);

const collection: Array<Record<string, unknown> & { dateAdded: number }> = [];
const labels = new Map<string, LabelSearchEntity & { groupIds: string[] }>();
const missing = new Set<string>();
const editionsOf = new Map<string, number>();
for (const [index, group] of groups.entries()) {
  const { releases, discogsMasterUrl, listeningLinks, availableFormats } = await patiently(() => gateway.getReleaseGroupReleases(group.releaseGroupId));
  if (releases.length === 0) {
    missing.add(group.releaseGroupId);
    continue;
  }
  editionsOf.set(group.releaseGroupId, releases.length);
  const details: Record<string, unknown> = {};
  const album = demoAlbumFor(group);
  if (album) {
    const place = DEMO_ALBUMS.indexOf(album);
    const genres = await patiently(() => fetchReleaseGroupGenres(group.releaseGroupId, APP));
    const years = releases.map(({ year }) => year).filter(Boolean).sort();
    const vinyl = releases
      .filter((release) => isVinyl(release) && release.releaseStatus === 'Official' && release.releaseDate)
      .sort((a, b) => Number(!/^(GB|US|XE|XW)$/.test(a.country ?? '')) - Number(!/^(GB|US|XE|XW)$/.test(b.country ?? '')) || a.releaseDate!.localeCompare(b.releaseDate!));
    if (vinyl.length === 0) throw new Error(`No vinyl of ${group.title}`);
    const copies = album.pressings === 2 ? [vinyl[0], vinyl.find(({ year }) => year !== vinyl[0].year)!] : [vinyl[0]];
    for (const [copy, release] of copies.entries()) {
      const raw = await patiently(async () => {
        const res = await fetchMusicBrainz(`https://musicbrainz.org/ws/2/release/${release.musicBrainzId}?fmt=json&inc=recordings+labels+media`, APP);
        if (!res.ok) throw new Error(`MusicBrainz answered ${res.status}`);
        return (await res.json()) as MusicBrainzReleaseDetails;
      });
      details[release.musicBrainzId!] = toRecordDetails(raw);
      const label = raw['label-info']?.[0]?.label as { id: string; name: string; type?: string; disambiguation?: string; 'sort-name'?: string } | undefined;
      if (label) {
        const known = labels.get(label.id) ?? { id: label.id, name: label.name, type: label.type, disambiguation: label.disambiguation, sortName: label['sort-name'], groupIds: [] };
        if (!known.groupIds.includes(group.releaseGroupId)) known.groupIds.push(group.releaseGroupId);
        labels.set(label.id, known);
      }
      const added = FIRST_ADDED + ((place + copy * 20) / (DEMO_ALBUMS.length + 20)) * (LAST_ADDED - FIRST_ADDED);
      collection.push({
        releaseId: release.musicBrainzId,
        groupId: group.releaseGroupId,
        albumYear: years[0],
        genres,
        vinyl: copy === copies.length - 1 ? album.vinyl : undefined,
        dateAdded: Math.round(added),
      });
    }
  }
  const { songs } = (await patiently(() => fetchRecordDetails({ releaseGroupId: group.releaseGroupId }, APP))) ?? { songs: [] };
  await writeFile(
    path.join(OUT, 'albums', `${group.releaseGroupId}.json`),
    JSON.stringify({ availableFormats, discogsMasterUrl, listeningLinks, releases: releases.map((release) => slim(release, group)), songs, details }),
  );
  if (index % 20 === 0) console.log(`[demo] ${index + 1} of ${groups.length} albums`);
}
await getCovers;

const planned = DEMO_ALBUMS.reduce((sum, { pressings = 1 }) => sum + pressings, 0);
if (collection.length !== planned) throw new Error(`Collected ${collection.length} records instead of ${planned}`);

const ids = new Set(artists.map(({ id }) => id));
const similar: Record<string, Array<{ id: string; name: string }>> = {};
for (const { id } of artists) {
  const url = new URL('https://labs.api.listenbrainz.org/similar-artists/json');
  url.searchParams.set('artist_mbids', id);
  url.searchParams.set('algorithm', 'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30');
  const found = (await askListenBrainz<Array<{ artist_mbid: string; name: string }>>(url.href)) ?? [];
  // Only artists with a page of their own in the demo.
  similar[id] = found.filter((other) => other.artist_mbid !== id && ids.has(other.artist_mbid)).slice(0, 12)
    .map((other) => ({ id: other.artist_mbid, name: other.name }));
}

const listeningLinks: Record<string, ListeningLinks> = {};
for (const { id } of artists) listeningLinks[id] = await patiently(() => fetchArtistListeningLinks(id, APP));

// Without artwork of our own, the app would go looking for it at the Cover Art Archive.
const shown = groups.filter(({ releaseGroupId, hasArt }) => hasArt && !missing.has(releaseGroupId));
for (const { releaseGroupId, hasArt } of groups) {
  if (!hasArt) await rm(path.join(OUT, 'albums', `${releaseGroupId}.json`), { force: true });
}

const editions = ({ releaseGroupId }: { releaseGroupId: string }) => editionsOf.get(releaseGroupId) ?? 0;
const bestKnown = Object.fromEntries(
  artists.map(({ id }) => [
    id,
    shown
      .filter((group) => group.artistId === id && group.primaryType === 'Album' && !group.secondaryTypes?.length)
      .sort((a, b) => editions(b) - editions(a))
      .slice(0, 3)
      .map(({ releaseGroupId }) => releaseGroupId),
  ]),
);

const catalog = {
  artists: artists.map(({ score: _score, ...artist }) => artist),
  groups: shown.map(({ releaseGroupUrl: _url, hasArt: _hasArt, ...group }) => ({ ...group, secondaryTypes: group.secondaryTypes?.length ? group.secondaryTypes : undefined })),
  labels: [...labels.values()],
  similar,
  bestKnown,
  listeningLinks,
  collection,
};
await writeFile(path.join(OUT, 'catalog.json'), JSON.stringify(catalog));
console.log(`[demo] Done: ${collection.length} records, ${catalog.groups.length} albums, ${groups.length - catalog.groups.length} left out.`);
