import { apiFetch } from '../lib/apiFetch';

export interface Features {
  liveLookup: boolean;
  sleeveStraightening: boolean;
}

export const getFeatures = async (): Promise<Features> => {
  const res = await apiFetch('/api/features');
  if (!res.ok) throw new Error(`Failed to load features (${res.status})`);
  return res.json();
};
