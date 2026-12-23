import type { ArtistSearchEntity, CaptureItem, LabelSearchEntity, RecordDetails, SearchResultGroup, Song, VinylLook, VinylRecord } from '../../types';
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
  collection: Array<{ releaseId: string; groupId: string; albumYear?: string; genres: string[]; vinyl?: VinylLook; dateAdded: number }>;
}

/** Everything a visitor can change. */
export interface DemoState {
  collection: VinylRecord[];
  settings: UserSettings;
  captures: CaptureItem[];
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

export type ApiHandler = (url: string, init?: RequestInit) => Promise<Response>;

export function createDemoBackend(_deps: DemoBackendDeps): ApiHandler {
  return async () => Response.json({ error: 'Not in the demo' }, { status: 404 });
}
