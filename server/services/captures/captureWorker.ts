import type { AuthenticatedUser } from '../../auth.js';
import { getUserVisionCallCount, incrementUserVisionCallCount, refundUserVisionCall } from '../../db.js';
import { accessFor } from '../../liveConfig.js';
import { logEvent, logWarn, newRequestId } from '../../logger.js';
import type { BlobStorageProvider } from '../../storage/BlobStorageProvider.js';
import { visionDateKey } from '../../visionQuota.js';
import type { VisionIdentifyResult } from '../visionProvider/index.js';
import {
  nextCapture,
  photoKey,
  setWaitingForScans,
  updateCapture,
  usersWithWork,
  type CaptureItem,
} from './captureStore.js';
import { findConfidentMatch, type CaptureGroup } from './matchAlbum.js';

const SCOPE = 'captures';
const MAX_ATTEMPTS = 3;
const MAX_GUESSES_TO_LOOK_UP = 3;
const DEFAULT_RETRY_DELAY_MS = 30_000;
const CHECK_INTERVAL_MS = 5_000;

export interface CaptureWorkerDeps {
  storage: Pick<BlobStorageProvider, 'get'>;
  identify: (photo: Buffer, requestId: string) => Promise<VisionIdentifyResult>;
  searchGroups: (intent: { artist: string; title: string; year?: string }) => Promise<CaptureGroup[]>;
  /** A looser search, for when no guess matches anything. */
  searchSimilar: (intent: { artist: string; title: string; year?: string }) => Promise<CaptureGroup[]>;
  now?: () => number;
  retryDelayMs?: number;
}

export interface CaptureWorker {
  /** Starts work in the background if it isn't already running. */
  kick(): void;
  /** Works until nothing is due. */
  drain(): Promise<void>;
  /** Resumes unfinished work now, then keeps checking for retries, resets and new days. */
  start(): void;
}

/**
 * Identifies captured photos one at a time, taking turns between users.
 * Progress is saved after the paid AI step, so a failed lookup or a restart
 * only ever repeats the free part.
 */
export function createCaptureWorker(deps: CaptureWorkerDeps): CaptureWorker {
  const now = deps.now ?? Date.now;
  const retryDelayMs = deps.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  /** Users in the order they were last served, most recent last. */
  const served: string[] = [];
  let running: Promise<void> | null = null;

  function takeNext(): { user: AuthenticatedUser; item: CaptureItem } | undefined {
    const users = usersWithWork().sort((a, b) => served.indexOf(a.uid) - served.indexOf(b.uid));
    for (const user of users) {
      const used = getUserVisionCallCount(visionDateKey(now()), user.uid);
      setWaitingForScans(user.uid, used >= accessFor(user).limit);
      const item = nextCapture(user.uid, now(), retryDelayMs);
      if (!item) continue;
      const previous = served.indexOf(user.uid);
      if (previous >= 0) served.splice(previous, 1);
      served.push(user.uid);
      return { user, item };
    }
    return undefined;
  }

  function recordFailure(item: CaptureItem, reason: string, requestId: string): void {
    const attempts = item.attempts + 1;
    const gaveUp = attempts >= MAX_ATTEMPTS;
    logWarn(SCOPE, requestId, gaveUp ? 'Giving up on photo' : 'Photo will be retried', { attempts, reason });
    updateCapture(item, { attempts, error: reason, ...(gaveUp && { status: 'failed' }) }, now());
  }

  async function identify(item: CaptureItem, requestId: string): Promise<void> {
    const photo = await deps.storage.get(photoKey(item.photoId));
    if (!photo) {
      updateCapture(item, { status: 'failed', error: 'photo_missing' }, now());
      return;
    }

    const dateKey = visionDateKey(now());
    incrementUserVisionCallCount(dateKey, item.userId);
    let result: VisionIdentifyResult;
    try {
      result = await deps.identify(photo, requestId);
    } catch (err) {
      refundUserVisionCall(dateKey, item.userId);
      logWarn(SCOPE, requestId, 'AI identification threw', { error: String(err) });
      recordFailure(item, 'ai_unavailable', requestId);
      return;
    }
    if (result.noProviderAnswered) {
      refundUserVisionCall(dateKey, item.userId);
      recordFailure(item, 'ai_unavailable', requestId);
      return;
    }

    const { guesses } = result;
    updateCapture(
      item,
      {
        status: guesses.length > 0 ? 'identified' : 'unrecognised',
        guesses,
        attempts: 0,
        error: result.isAlbumCover ? null : 'not_a_sleeve',
      },
      now(),
    );
  }

  async function lookUp(item: CaptureItem, requestId: string): Promise<void> {
    try {
      for (const guess of item.guesses.slice(0, MAX_GUESSES_TO_LOOK_UP)) {
        const matchedGroups = await deps.searchGroups({ artist: guess.artist, title: guess.title, year: guess.year });
        if (matchedGroups.length === 0) continue;
        const chosenGroup = findConfidentMatch(guess, matchedGroups);
        updateCapture(
          item,
          { status: chosenGroup ? 'ready' : 'needs_choice', matchedGroups, chosenGroup, attempts: 0, error: null },
          now(),
        );
        return;
      }
      const [best] = item.guesses;
      const similar = best ? await deps.searchSimilar({ artist: best.artist, title: best.title, year: best.year }) : [];
      if (similar.length > 0) {
        // Only similar, so a person always decides.
        updateCapture(item, { status: 'needs_choice', matchedGroups: similar, chosenGroup: null, attempts: 0, error: null }, now());
        return;
      }
    } catch (err) {
      logWarn(SCOPE, requestId, 'MusicBrainz lookup failed', { error: String(err) });
      recordFailure(item, 'lookup_failed', requestId);
      return;
    }
    updateCapture(item, { status: 'unrecognised', attempts: 0, error: null }, now());
  }

  async function work(): Promise<void> {
    for (let next = takeNext(); next; next = takeNext()) {
      const { item } = next;
      const requestId = newRequestId();
      logEvent(SCOPE, requestId, item.status === 'queued' ? 'Identifying photo' : 'Looking up album', { id: item.id });
      try {
        if (item.status === 'queued') await identify(item, requestId);
        else await lookUp(item, requestId);
      } catch (err) {
        logWarn(SCOPE, requestId, 'Unexpected error', { error: String(err) });
        recordFailure(item, 'unexpected', requestId);
      }
    }
  }

  function drain(): Promise<void> {
    running ??= work().finally(() => {
      running = null;
    });
    return running;
  }

  function kick(): void {
    drain().catch((err) => logWarn(SCOPE, '-', 'Capture worker stopped; it will restart shortly', { error: String(err) }));
  }

  return {
    kick,
    drain,
    start() {
      kick();
      setInterval(kick, CHECK_INTERVAL_MS).unref();
    },
  };
}
