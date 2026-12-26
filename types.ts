export interface VinylRecord {
  id: string;
  artist: string;
  title: string;
  year?: string;
  /** When the album first came out. `year` is this edition's. */
  albumYear?: string;
  releaseDate?: string;
  genre?: string;
  /** The album's genres on MusicBrainz, strongest first. Missing until they've been looked up. */
  genres?: string[];
  format?: string;
  country?: string;
  releaseStatus?: string;
  edition?: string;
  musicBrainzId?: string;
  releaseGroupId?: string;
  releaseGroupTitle?: string;
  releaseGroupUrl?: string;
  releaseUrl?: string;
  discogsUrl?: string;
  thumbnailUrl?: string;
  coverUrl?: string; // URL or Base64
  coverSource?: 'user' | 'musicbrainz';
  dateAdded: number;
  notes?: string;
  /** What this pressing's vinyl looks like. Plain black when missing. */
  vinyl?: VinylLook;
  /** The latest match that can be undone: what the user had called the album before it. */
  matchedFrom?: MatchedFrom;
}

export interface MatchedFrom {
  artist: string;
  title: string;
  /** When it was matched, in milliseconds. */
  at: number;
  /** Whether the user already had the album it was matched to, so the two became one. */
  joined: boolean;
}

export interface VinylLook {
  kind: 'solid' | 'clear' | 'splatter' | 'marble' | 'half';
  main: string;
  /** Only used by the two-colour kinds. */
  second: string;
}

export interface Song {
  /** As printed on the release: "A1" on vinyl, "1" on a CD. */
  number: string;
  /** Which disc it's on, from 1. */
  disc: number;
  title: string;
  seconds?: number;
}

/** What's worth reading on a sleeve, from MusicBrainz. */
export interface RecordDetails {
  songs: Song[];
  /** Only known when the exact edition is. */
  label?: string;
  catalogNumber?: string;
  barcode?: string;
}

export interface SearchRelease extends VinylRecord {
  releaseGroupId?: string;
  releaseGroupTitle?: string;
  releaseGroupUrl?: string;
  releaseUrl?: string;
}

// Release-group-only: title/artist/type/date/cover-art. Formats, release
// count, and discogs-master-url don't exist here anymore — they only become
// known once a group is deliberately expanded, see SearchGroupReleases.
export interface SearchResultGroup {
  releaseGroupId: string;
  title: string;
  artist: string;
  firstReleaseDate?: string;
  secondaryTypes?: string[];
  releaseGroupUrl: string;
  thumbnailUrl?: string;
  /** MusicBrainz's Album/Single/EP/etc. classification — same title, different real release. */
  primaryType?: string;
}

/** An artist like one in the collection, with a few of their best-known albums, best first. */
export interface SimilarArtistAlbums {
  id: string;
  name: string;
  albums: SearchResultGroup[];
}

/** An artist with albums in the collection, and everything they've made. */
export interface OwnedArtist {
  /** MusicBrainz artist id. */
  id: string;
  name: string;
  /** The albums of theirs in the collection, of any type, by MusicBrainz id. */
  ownedIds: string[];
  /** Every studio album, owned or not, oldest first. */
  studioAlbums: SearchResultGroup[];
}

export interface OwnedArtists {
  artists: OwnedArtist[];
  /** How many albums and artists are still to be looked up. Ask again for the rest while there are any. */
  waiting: number;
}

export interface SearchResultPage {
  query: string;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  isTotalExact: boolean;
  groups: SearchResultGroup[];
  /** True when nothing matched, so these are only similar. */
  isLoose?: boolean;
}

export interface SearchIntent {
  artist?: string;
  title?: string;
  year?: string;
  label?: string;
  artistId?: string;
  labelId?: string;
  format?: string;
  country?: string;
  primaryTypes?: string[];
  excludePrimaryTypes?: string[];
  discographyBrowse?: boolean;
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

export interface SearchEntityPage<T> {
  query: string;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
  entities: T[];
}

export type SearchMode = 'simple' | 'indexed' | 'quick';

/** Pages for exactly this artist or album. Mirrors server/services/search/listeningLinks.ts. */
export interface ListeningLinks {
  spotify?: string;
  bandcamp?: string;
  soundcloud?: string;
}

export interface SearchGroupReleases {
  releaseGroupId: string;
  availableFormats: string[];
  discogsMasterUrl?: string;
  listeningLinks?: ListeningLinks;
  releases: SearchRelease[];
}

export interface ScanResult {
  artist: string;
  title: string;
  year?: string;
  genre?: string;
  confidence: number;
}

export interface ScanVisionSuggestion {
  artist: string;
  title: string;
  year?: string;
  genre?: string;
  confidence: number;
  /** Whether MusicBrainz has this album. Missing when it wasn't looked up, or couldn't be. */
  validated?: boolean;
  /** The release groups that background search found (empty when not validated). */
  matchedGroups?: SearchResultGroup[];
  /** Albums merely like this guess. Set, even if empty, once a looser search has run. */
  similarGroups?: SearchResultGroup[];
  /** Which of its albums have the cover in the photo. Missing when none could be compared. */
  coverMatchIds?: string[];
}

/** Response from GET /api/scan/quota — the user's remaining daily AI-scan allowance. */
export interface ScanQuota {
  used: number;
  limit: number;
  remaining: number;
  /** True for admins, who can clear their own usage from Settings. */
  canReset: boolean;
}

export interface ScanVisionMetadata {
  guesses: ScanVisionSuggestion[];
  suggestedQuery?: string;
}

export interface AiFailure {
  provider: string;
  model: string;
  reason: string;
}

/** Response from POST /api/scan */
export type ScanResponse =
  | { matched: true; record: VinylRecord }
  | {
      matched: false;
      vision?: ScanVisionMetadata;
      notAlbumCover?: boolean;
      limitReached?: boolean;
      aiUnavailable?: boolean;
      /** Why, for admins only. */
      aiFailures?: AiFailure[];
    };

/** How far a scan has got, sent by the server as each step starts. */
export type ScanProgress =
  | { step: 'collection' }
  | { step: 'ai' }
  /** `loosening` once no guess was found and similar albums are being looked for. */
  | { step: 'musicbrainz'; bestGuess: string; checked: number; total: number; compared?: number; loosening?: boolean };

export interface ScanHistorySearchEntry {
  intent: SearchIntent;
  resultGroups: SearchResultGroup[];
  /** True when the results were only similar. */
  isLoose?: boolean;
  searchedAt: number;
}

/** A persisted AI-assisted scan: captured photo + raw vision guesses + every search run against them. */
export interface ScanHistoryEntry {
  id: string;
  createdAt: number;
  imageUrl: string | null;
  visionGuesses: ScanVisionSuggestion[];
  suggestedQuery?: string;
  initialSuggestions: VinylRecord[];
  searches: ScanHistorySearchEntry[];
}

/** Payload for POST /api/scan-history (persisting a fresh AI-assisted scan) */
export interface ScanHistoryCreatePayload {
  capturedImage: string;
  visionGuesses?: ScanVisionSuggestion[];
  suggestedQuery?: string;
  initialSuggestions?: VinylRecord[];
}

export type CaptureStatus =
  | 'queued'
  | 'waiting_for_scans'
  | 'identified'
  | 'ready'
  | 'needs_choice'
  | 'possibly_owned'
  | 'unrecognised'
  | 'failed';

/** One photo from "Add many", saved on the server until it's added or discarded. */
export interface CaptureItem {
  id: string;
  photoUrl: string;
  createdAt: number;
  status: CaptureStatus;
  guesses: ScanVisionSuggestion[];
  matchedGroups: SearchResultGroup[];
  chosenGroup: SearchResultGroup | null;
  /** The collection record this photo resembles. */
  possibleOwnedId: string | null;
  error: string | null;
}

/** Response from GET /api/captures */
export interface CaptureTray {
  items: CaptureItem[];
  /** True while photos are still being identified. */
  isRunning: boolean;
}

/** Response from POST /api/captures/add, as lists of item ids. */
export interface AddCapturesResult {
  added: string[];
  alreadyOwned: string[];
  skipped: string[];
}
