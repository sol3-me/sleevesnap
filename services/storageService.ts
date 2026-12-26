import { apiFetch } from '../lib/apiFetch';
import { RecordDetails, VinylLook, VinylRecord } from '../types';

// ---------------------------------------------------------------------------
// Collection – persisted server-side via REST API
// ---------------------------------------------------------------------------

export const getCollection = async (): Promise<VinylRecord[]> => {
  const res = await apiFetch('/api/collection');
  if (!res.ok) throw new Error('Failed to load collection.');
  return res.json();
};

export const addRecord = async (record: VinylRecord): Promise<boolean> => {
  const res = await apiFetch('/api/collection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record),
  });
  if (res.status === 409) return false; // duplicate
  return res.ok;
};

export interface SaveAlbumRequest {
  albumId: string;
  artist: string;
  title: string;
  /** Every edition owned from now on. Any other edition of this album is removed. Empty only for a new album. */
  editions: VinylRecord[];
  /** When the album first came out. Used when there's no edition to take it from. */
  releaseDate?: string;
  /** Bare base64. Becomes the cover if the album is new. */
  photo?: string;
  /** Set to 'musicbrainz' for the official artwork instead, with the photo only for when that's missing. */
  coverSource?: VinylRecord['coverSource'];
  /** What the pressing being added looks like. Null is plain black. Left out, it isn't changed. */
  vinyl?: VinylLook | null;
}

export const saveAlbum = async ({ albumId, ...album }: SaveAlbumRequest): Promise<VinylRecord[]> => {
  const res = await apiFetch(`/api/collection/albums/${encodeURIComponent(albumId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(album),
  });
  if (!res.ok) throw new Error('Failed to save album.');
  return ((await res.json()) as { records: VinylRecord[] }).records;
};

export interface SaveUnmatchedRequest {
  artist: string;
  title: string;
  /** Bare base64. Becomes the cover. */
  photo?: string;
  /** Null is plain black. */
  vinyl?: VinylLook | null;
}

/** Saves an album without a MusicBrainz match. If it's already owned, answers with the record that's there. */
export const saveUnmatched = async (album: SaveUnmatchedRequest): Promise<{ record: VinylRecord; isNew: boolean }> => {
  const res = await apiFetch('/api/collection/unmatched', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(album),
  });
  if (!res.ok && res.status !== 409) throw new Error('Failed to save album.');
  return { record: ((await res.json()) as { record: VinylRecord }).record, isNew: res.ok };
};

export interface MatchAlbumRequest {
  /** Any record of the unmatched album. */
  recordId: string;
  releaseGroupId: string;
  artist: string;
  title: string;
  releaseDate?: string;
}

/** Links an unmatched album to one on MusicBrainz. */
export const matchAlbum = async ({ recordId, ...match }: MatchAlbumRequest): Promise<void> => {
  const res = await apiFetch(`/api/collection/${encodeURIComponent(recordId)}/match`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(match),
  });
  if (!res.ok) throw new Error('Failed to match album.');
};

/** Undoes an album's latest match. Answers with the album that's unmatched now. */
export const unmatchAlbum = async (recordId: string): Promise<VinylRecord[]> => {
  const res = await apiFetch(`/api/collection/${encodeURIComponent(recordId)}/unmatch`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to undo the match.');
  return ((await res.json()) as { records: VinylRecord[] }).records;
};

export const removeRecord = async (id: string): Promise<void> => {
  const res = await apiFetch(`/api/collection/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to remove record.');
};

export const clearCollection = async (): Promise<void> => {
  await apiFetch('/api/collection', { method: 'DELETE' });
};

export interface ImportCollectionResult {
  added: number;
  duplicates: number;
}

export const importCollection = async (records: VinylRecord[]): Promise<ImportCollectionResult> => {
  const res = await apiFetch('/api/collection/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ records }),
  });
  if (!res.ok) throw new Error('Failed to import collection');
  return res.json();
};

/** Changes what a pressing's vinyl looks like. Null is plain black. */
export const setRecordVinyl = async (id: string, vinyl: VinylLook | null): Promise<VinylRecord> => {
  const res = await apiFetch(`/api/collection/${encodeURIComponent(id)}/vinyl`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vinyl }),
  });
  if (!res.ok) throw new Error('Failed to save vinyl.');
  return ((await res.json()) as { record: VinylRecord }).record;
};

/** Changes when a pressing joined the collection. */
export const setRecordDateAdded = async (id: string, dateAdded: number): Promise<VinylRecord> => {
  const res = await apiFetch(`/api/collection/${encodeURIComponent(id)}/date-added`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dateAdded }),
  });
  if (!res.ok) throw new Error('Failed to save the date.');
  return ((await res.json()) as { record: VinylRecord }).record;
};

export const getRecordDetails = async (id: string): Promise<RecordDetails> => {
  const res = await apiFetch(`/api/records/${encodeURIComponent(id)}/details`);
  if (!res.ok) throw new Error('Failed to load songs.');
  return res.json();
};

/** Uploads a custom cover photo (bare base64, no data-URL prefix) for an existing record. */
export const setRecordCoverPhoto = async (id: string, base64Photo: string): Promise<VinylRecord> => {
  const res = await apiFetch(`/api/collection/${encodeURIComponent(id)}/cover`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photo: base64Photo }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? 'Failed to set cover photo.');
  }
  const data = await res.json() as { record: VinylRecord };
  return data.record;
};

/** Reverts to the MusicBrainz-sourced cover — the previously uploaded photo stays in storage so this can be toggled back. */
export const revertRecordCoverToMusicBrainz = async (id: string): Promise<VinylRecord> => {
  const res = await apiFetch(`/api/collection/${encodeURIComponent(id)}/cover`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: 'musicbrainz' }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? 'Failed to revert cover.');
  }
  const data = await res.json() as { record: VinylRecord };
  return data.record;
};