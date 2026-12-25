import { apiFetch } from '../lib/apiFetch';

export interface LiveCovers {
  /** A record has one for each picture of its sleeve. */
  covers: Array<{ recordId: string; swatch: string }>;
  /** How many albums have a picture the server hasn't fetched yet. */
  missing: number;
}

export const getLiveCovers = async (): Promise<LiveCovers> => {
  const res = await apiFetch('/api/live-lookup/covers');
  if (!res.ok) throw new Error(`Failed to load covers for live lookup (${res.status})`);
  return res.json();
};
