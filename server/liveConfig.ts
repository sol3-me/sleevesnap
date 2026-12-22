import type { AuthenticatedUser } from './auth.js';

export type FeatureRollout = 'off' | 'admins' | 'everyone';

/** Raw parameter values as typed into the config dashboard; undefined = not set there. */
export interface RawLiveConfig {
  scan_limits?: string;
  gemini_model?: string;
  live_lookup?: string;
}

export interface LiveConfigSource {
  load(): Promise<RawLiveConfig>;
}

export interface LiveConfig {
  defaultLimit: number;
  adminLimit: number;
  admins: string[];
  people: Record<string, number>;
  geminiModel: string;
  liveLookup: FeatureRollout;
}

export interface UserAccess {
  limit: number;
  isAdmin: boolean;
  features: { liveLookup: boolean };
}

export function getLiveConfig(): LiveConfig {
  return { defaultLimit: -1, adminLimit: -1, admins: [], people: {}, geminiModel: '', liveLookup: 'off' };
}

export async function refreshLiveConfig(_source: LiveConfigSource): Promise<void> {}

export function resetLiveConfig(): void {}

export function accessFor(_user: AuthenticatedUser): UserAccess {
  return { limit: -1, isAdmin: false, features: { liveLookup: false } };
}
