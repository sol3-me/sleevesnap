import { apiFetch } from '../lib/apiFetch';
import type { CardSize } from '../lib/collectionGrid';

export interface UserSettings {
  cardSize: CardSize;
  preferredFormat: string | null;
  preferredRegion: string | null;
  /** The record shelf's saved choices, null if never changed. Missing until they've loaded. */
  shelf?: object | null;
}

export type UserSettingsUpdate = Partial<UserSettings>;

const DEFAULT_SETTINGS: UserSettings = { cardSize: 'M', preferredFormat: null, preferredRegion: null };

export const getSettings = async (): Promise<UserSettings> => {
  const res = await apiFetch('/api/settings');
  if (!res.ok) return DEFAULT_SETTINGS;
  return res.json();
};

export const updateSettings = async (update: UserSettingsUpdate): Promise<UserSettings> => {
  const res = await apiFetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  });
  if (!res.ok) throw new Error('Failed to update settings');
  return res.json();
};
