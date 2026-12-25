import type { AuthenticatedUser } from './auth.js';
import { logEvent, logWarn } from './logger.js';

export type FeatureRollout = 'off' | 'admins' | 'everyone';

/** Raw parameter values as typed into the config dashboard; undefined = not set there. */
export interface RawLiveConfig {
  scan_limits?: string;
  gemini_model?: string;
  openrouter_model?: string;
  live_lookup?: string;
  sleeve_straightening?: string;
}

export interface LiveConfigSource {
  load(): Promise<RawLiveConfig>;
}

interface ScanLimits {
  defaultLimit: number;
  adminLimit: number;
  /** Lower-cased emails. */
  admins: string[];
  /** Lower-cased email → daily limit. */
  people: Record<string, number>;
}

export interface LiveConfig extends ScanLimits {
  geminiModel: string;
  openRouterModel: string;
  liveLookup: FeatureRollout;
  sleeveStraightening: FeatureRollout;
}

export interface UserAccess {
  limit: number;
  isAdmin: boolean;
  features: { liveLookup: boolean; sleeveStraightening: boolean };
}

const SCOPE = 'live-config';
const REFRESH_INTERVAL_MS = 60_000;
const FALLBACK_DAILY_LIMIT = 5;
const FALLBACK_ADMIN_LIMIT = 500;
const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_OPENROUTER_MODEL = 'openai/gpt-6-luna';

let lastGood: LiveConfig | null = null;

const isLimit = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

function fallbackConfig(): LiveConfig {
  const fromEnv = process.env.VISION_DAILY_LIMIT?.trim();
  const envLimit = fromEnv ? Number(fromEnv) : NaN;
  return {
    defaultLimit: isLimit(envLimit) ? envLimit : FALLBACK_DAILY_LIMIT,
    adminLimit: FALLBACK_ADMIN_LIMIT,
    admins: [],
    people: {},
    geminiModel: FALLBACK_GEMINI_MODEL,
    openRouterModel: FALLBACK_OPENROUTER_MODEL,
    liveLookup: 'off',
    sleeveStraightening: 'everyone',
  };
}

/** Returns null when any part is invalid, so a typo never half-applies. */
function parseScanLimits(raw: string, fallback: LiveConfig): ScanLimits | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;

  const {
    default: defaultLimit = fallback.defaultLimit,
    adminLimit = fallback.adminLimit,
    admins = [],
    people = {},
  } = parsed as Record<string, unknown>;

  if (!isLimit(defaultLimit) || !isLimit(adminLimit)) return null;
  if (!Array.isArray(admins) || !admins.every((email) => typeof email === 'string')) return null;
  if (typeof people !== 'object' || people === null || Array.isArray(people)) return null;
  const entries = Object.entries(people);
  if (!entries.every((entry): entry is [string, number] => isLimit(entry[1]))) return null;

  return {
    defaultLimit,
    adminLimit,
    admins: admins.map(normalizeEmail),
    people: Object.fromEntries(entries.map(([email, limit]) => [normalizeEmail(email), limit])),
  };
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

// The model name goes into a request URL, so only plain names are accepted.
const parseModel = (raw: string) => (/^[a-z0-9][a-z0-9.-]*$/i.test(raw.trim()) ? raw.trim() : null);

const parseOpenRouterModel = (raw: string) =>
  /^[a-z0-9][a-z0-9.-]*\/[a-z0-9][a-z0-9.:-]*$/i.test(raw.trim()) ? raw.trim() : null;

const parseRollout = (raw: string): FeatureRollout | null =>
  raw === 'off' || raw === 'admins' || raw === 'everyone' ? raw : null;

export function getLiveConfig(): LiveConfig {
  return lastGood ?? fallbackConfig();
}

/**
 * Loads the dashboard values. Never throws: a failed load or an invalid value
 * keeps the last good one, while a parameter deleted from the dashboard goes
 * back to its built-in default.
 */
export async function refreshLiveConfig(source: LiveConfigSource): Promise<void> {
  let raw: RawLiveConfig;
  try {
    raw = await source.load();
  } catch (err) {
    logWarn(SCOPE, '-', 'Could not load live config; keeping current values', { error: String(err) });
    return;
  }

  const current = getLiveConfig();
  const fallback = fallbackConfig();

  function resolve<T>(name: keyof RawLiveConfig, parse: (value: string) => T | null, kept: T, unset: T): T {
    const value = raw[name];
    if (value === undefined) return unset;
    const parsed = parse(value);
    if (parsed === null) {
      // Deliberately not logging the value: it contains email addresses.
      logWarn(SCOPE, '-', `Ignoring invalid value for ${name}; keeping the current one`);
      return kept;
    }
    return parsed;
  }

  const scanLimits = ({ defaultLimit, adminLimit, admins, people }: LiveConfig): ScanLimits => ({
    defaultLimit,
    adminLimit,
    admins,
    people,
  });

  lastGood = {
    ...resolve('scan_limits', (value) => parseScanLimits(value, fallback), scanLimits(current), scanLimits(fallback)),
    geminiModel: resolve('gemini_model', parseModel, current.geminiModel, fallback.geminiModel),
    openRouterModel: resolve(
      'openrouter_model',
      parseOpenRouterModel,
      current.openRouterModel,
      fallback.openRouterModel,
    ),
    liveLookup: resolve('live_lookup', parseRollout, current.liveLookup, fallback.liveLookup),
    sleeveStraightening: resolve(
      'sleeve_straightening',
      parseRollout,
      current.sleeveStraightening,
      fallback.sleeveStraightening,
    ),
  };
}

/** Loads now, then keeps reloading in the background without holding the process open. */
export async function startLiveConfig(source: LiveConfigSource): Promise<void> {
  await refreshLiveConfig(source);
  setInterval(() => void refreshLiveConfig(source), REFRESH_INTERVAL_MS).unref();
  logEvent(SCOPE, '-', lastGood ? 'Live config loaded' : 'Live config not loaded yet; using defaults');
}

/** Test helper: forget everything loaded. */
export function resetLiveConfig(): void {
  lastGood = null;
}

/**
 * What this user is allowed right now. Email-based rules need a verified
 * address: otherwise anyone could sign up with an admin's email.
 */
export function accessFor(user: AuthenticatedUser): UserAccess {
  const config = getLiveConfig();
  const email = user.emailVerified && user.email ? normalizeEmail(user.email) : null;
  const isAdmin = email !== null && config.admins.includes(email);
  const personal = email !== null && Object.hasOwn(config.people, email) ? config.people[email] : undefined;

  const canSee = (rollout: FeatureRollout) => rollout === 'everyone' || (rollout === 'admins' && isAdmin);

  return {
    limit: personal ?? (isAdmin ? config.adminLimit : config.defaultLimit),
    isAdmin,
    features: { liveLookup: canSee(config.liveLookup), sleeveStraightening: canSee(config.sleeveStraightening) },
  };
}
