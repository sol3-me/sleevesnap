import { Router, type Request, type Response } from 'express';
import type { AuthenticatedUser } from '../auth.js';
import {
  getUserVisionCallCount,
  incrementUserVisionCallCount,
  refundUserVisionCall,
  resetUserVisionCalls,
} from '../db.js';
import { computeHash } from '../imageHash.js';
import { accessFor } from '../liveConfig.js';
import { logEvent, logWarn, newRequestId } from '../logger.js';
import { closestOwnedPhoto, PHOTO_MATCH_THRESHOLD } from '../photoMatch.js';
import { identifyVinyl, ProviderFailure, VisionScanResult } from '../services/visionProvider/index.js';
import { visionDateKey } from '../visionQuota.js';
import { searchGroupsByIntent, searchSimilarGroups } from './search.js';

export const scanRouter = Router();

interface CollectionRow {
  id: string;
  artist: string;
  title: string;
  year: string | null;
  release_date: string | null;
  genre: string | null;
  format: string | null;
  country: string | null;
  release_status: string | null;
  edition: string | null;
  musicbrainz_id: string | null;
  release_group_id: string | null;
  release_group_title: string | null;
  release_group_url: string | null;
  release_url: string | null;
  discogs_url: string | null;
  thumbnail_url: string | null;
  cover_url: string | null;
  date_added: number;
  notes: string | null;
  phash: string | null;
}

type ValidatedGroup = Awaited<ReturnType<typeof searchGroupsByIntent>>['groups'][number];

interface ValidatedGuess extends VisionScanResult {
  /** Whether MusicBrainz has this album. Left out when it wasn't looked up, or couldn't be. */
  validated?: boolean;
  /** The release groups that search found (empty when not validated). */
  matchedGroups: ValidatedGroup[];
  /** Albums merely like this guess. Set, even if empty, once a looser search has run. */
  similarGroups?: ValidatedGroup[];
}

interface VisionSuggestionsResult {
  vision?: {
    guesses: ValidatedGuess[];
    suggestedQuery?: string;
  };
  /** True when the AI determined the photo does not show a record sleeve at all. */
  notAlbumCover?: boolean;
  /** True when the user had no AI scans left today, so no provider was called. */
  limitReached?: boolean;
  /** Set when no AI provider answered, so the photo was never checked. */
  aiFailures?: ProviderFailure[];
}

/** Mirrors ScanProgress in the app's types.ts. */
type ScanProgress =
  | { step: 'ai'; retrying?: boolean }
  | { step: 'musicbrainz'; bestGuess: string; checked: number; total: number; loosening?: boolean };

/**
 * Answers with server-sent events if the app asked for them, so it can show
 * each step as it starts, or with plain JSON at the end if not.
 */
function openReply(req: Request, res: Response) {
  if (!req.get('accept')?.includes('text/event-stream')) {
    return { progress: (_progress: ScanProgress) => {}, finish: (result: object) => void res.json(result) };
  }
  // Without these, a proxy may hold every step back until the scan is over.
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const toEvent = (event: object) => `data: ${JSON.stringify(event)}\n\n`;
  return {
    progress: (progress: ScanProgress) => void res.write(toEvent({ progress })),
    finish: (result: object) => void res.end(toEvent({ result })),
  };
}

function rowToRecord(row: CollectionRow) {
  return {
    id: row.id,
    artist: row.artist,
    title: row.title,
    year: row.year ?? undefined,
    releaseDate: row.release_date ?? undefined,
    genre: row.genre ?? undefined,
    format: row.format ?? undefined,
    country: row.country ?? undefined,
    releaseStatus: row.release_status ?? undefined,
    edition: row.edition ?? undefined,
    musicBrainzId: row.musicbrainz_id ?? undefined,
    releaseGroupId: row.release_group_id ?? undefined,
    releaseGroupTitle: row.release_group_title ?? undefined,
    releaseGroupUrl: row.release_group_url ?? undefined,
    releaseUrl: row.release_url ?? undefined,
    discogsUrl: row.discogs_url ?? undefined,
    thumbnailUrl: row.thumbnail_url ?? undefined,
    coverUrl: row.cover_url ?? undefined,
    dateAdded: row.date_added,
    notes: row.notes ?? undefined,
  };
}

/**
 * POST /api/scan
 *
 * Accepts a base64-encoded JPEG/PNG and attempts to identify the vinyl sleeve
 * by comparing its perceptual hash (dHash) against hashes stored for every
 * record in the user's collection.
 *
 * Response:
 *   { matched: true,  record: VinylRecord }  – collection match found
 *   { matched: false }                        – no match; caller should prompt
 *                                               the user to search manually
 *
 * With `Accept: text/event-stream` the same response arrives as a last
 * `{ result }` event, after a `{ progress }` event for each step.
 */
scanRouter.post('/', async (req, res) => {
  const requestId = newRequestId();
  const startedAt = Date.now();
  const user = req.user;
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const { uid } = user;
  const { base64Image } = req.body;

  if (!base64Image || typeof base64Image !== 'string') {
    logEvent('scan', requestId, 'Rejected: base64Image missing or not a string');
    res.status(400).json({ error: 'base64Image is required' });
    return;
  }

  let imageBuffer: Buffer;
  try {
    imageBuffer = Buffer.from(base64Image, 'base64');
  } catch {
    logEvent('scan', requestId, 'Rejected: invalid base64 image data');
    res.status(400).json({ error: 'Invalid base64 image data' });
    return;
  }

  logEvent('scan', requestId, 'Image received', {
    bytes: imageBuffer.length,
    approxKB: Math.round(imageBuffer.length / 1024),
  });

  let scanHash: string;
  try {
    scanHash = await computeHash(imageBuffer);
  } catch (err) {
    logWarn('scan', requestId, 'Failed to hash image — upload rejected', { error: String(err) });
    res.status(400).json({ error: 'Could not process image' });
    return;
  }

  const { row: bestMatch, distance: bestDistance, compared } = closestOwnedPhoto<CollectionRow>(uid, scanHash);

  if (bestMatch && bestDistance <= PHOTO_MATCH_THRESHOLD) {
    logEvent('scan', requestId, 'Matched existing collection item', {
      recordId: bestMatch.id,
      artist: bestMatch.artist,
      title: bestMatch.title,
      distance: bestDistance,
      scannedRows: compared,
      totalMs: Date.now() - startedAt,
    });
    res.json({ matched: true, record: rowToRecord(bestMatch) });
    return;
  }

  logEvent('scan', requestId, 'No local collection match', {
    scannedRows: compared,
    bestDistance: Number.isFinite(bestDistance) ? bestDistance : null,
    threshold: PHOTO_MATCH_THRESHOLD,
  });

  const reply = openReply(req, res);
  const visionResult = await getVisionSuggestions(imageBuffer, user, requestId, reply.progress);

  logEvent('scan', requestId, 'Request complete', {
    matched: false,
    notAlbumCover: Boolean(visionResult.notAlbumCover),
    visionGuessCount: visionResult.vision?.guesses.length ?? 0,
    validatedGuessCount: visionResult.vision?.guesses.filter((g) => g.validated).length ?? 0,
    totalMs: Date.now() - startedAt,
  });
  if (visionResult.notAlbumCover) {
    reply.finish({ matched: false, notAlbumCover: true });
  } else if (visionResult.limitReached) {
    reply.finish({ matched: false, limitReached: true });
  } else if (visionResult.aiFailures) {
    // Provider details help an admin fix it and mean nothing to anyone else.
    reply.finish({
      matched: false,
      aiUnavailable: true,
      ...(accessFor(user).isAdmin && { aiFailures: visionResult.aiFailures }),
    });
  } else if (visionResult.vision) {
    reply.finish({ matched: false, vision: visionResult.vision });
  } else {
    reply.finish({ matched: false });
  }
});

const VALIDATION_GROUP_LIMIT = 3;
const DEFAULT_VALIDATION_GUESSES = 3;

function quotaFor(user: AuthenticatedUser) {
  const used = getUserVisionCallCount(visionDateKey(), user.uid);
  const { limit, isAdmin } = accessFor(user);
  return { used, limit, remaining: Math.max(0, limit - used), canReset: isAdmin };
}

/**
 * GET /api/scan/quota
 *
 * Read-only view of today's AI-scan allowance, for the client to show the
 * user how many scans they have left — never increments the counter.
 */
scanRouter.get('/quota', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  res.json(quotaFor(req.user));
});

/** POST /api/scan/quota/reset – an admin clears their own usage for today. */
scanRouter.post('/quota/reset', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (!accessFor(req.user).isAdmin) {
    res.status(403).json({ error: 'Only admins can reset AI scans' });
    return;
  }
  resetUserVisionCalls(visionDateKey(), req.user.uid);
  res.json(quotaFor(req.user));
});

/**
 * Runs the vision-assisted identification + MusicBrainz validation flow for
 * a photo that didn't match anything in the collection. Enforces a per-user
 * daily cap on vision-provider calls, set live per user (see liveConfig.ts).
 * A blocked scan isn't counted, and one no provider answered is refunded.
 * Never throws — any failure degrades to "no suggestions",
 * which the client already treats identically to today's plain no-match
 * state.
 */
async function getVisionSuggestions(
  imageBuffer: Buffer,
  user: AuthenticatedUser,
  requestId: string,
  onProgress: (progress: ScanProgress) => void,
): Promise<VisionSuggestionsResult> {
  const { uid } = user;
  const dateKey = visionDateKey();
  const { limit } = accessFor(user);
  const used = getUserVisionCallCount(dateKey, uid);

  logEvent('scan', requestId, 'Vision daily cap check', { used, limit, dateKey });

  if (used >= limit) {
    logEvent('scan', requestId, 'Vision call skipped — daily cap reached');
    return { limitReached: true };
  }
  // Counted before the first await, so parallel scans can't slip past the cap.
  incrementUserVisionCallCount(dateKey, uid);

  try {
    const visionStartedAt = Date.now();
    onProgress({ step: 'ai' });
    const identifyResult = await identifyVinyl(imageBuffer, requestId, () => onProgress({ step: 'ai', retrying: true }));
    if (identifyResult.noProviderAnswered) {
      refundUserVisionCall(dateKey, uid);
      return { aiFailures: identifyResult.failures ?? [] };
    }
    logEvent('scan', requestId, 'Vision guesses received', {
      isAlbumCover: identifyResult.isAlbumCover,
      guessCount: identifyResult.guesses.length,
      top: identifyResult.guesses[0],
      ms: Date.now() - visionStartedAt,
    });

    if (!identifyResult.isAlbumCover) {
      logEvent('scan', requestId, 'AI declined — photo does not appear to show a record sleeve; skipping validation searches');
      return { notAlbumCover: true };
    }

    const guesses = identifyResult.guesses;
    const [topGuess] = guesses;
    if (!topGuess) {
      logEvent('scan', requestId, 'No vision suggestion available — client will fall back to manual search');
      return {};
    }

    const validationGuessLimit = Math.max(
      1,
      Number(process.env.VISION_VALIDATION_GUESSES ?? DEFAULT_VALIDATION_GUESSES),
    );

    // Validate every guess with the same structured (indexed) release-group
    // search the user's own advanced search runs — a flat "artist title"
    // string match here previously produced both false negatives (word-order
    // noise) and false positives (title words matching the artist index).
    // Searches run in parallel; a failure leaves that one guess unchecked
    // rather than sinking the whole scan.
    const searching = {
      step: 'musicbrainz' as const,
      bestGuess: topGuess.title,
      checked: 0,
      total: Math.min(guesses.length, validationGuessLimit),
    };
    onProgress(searching);
    const validatedGuesses: ValidatedGuess[] = await Promise.all(
      guesses.map(async (guess, index): Promise<ValidatedGuess> => {
        if (index >= validationGuessLimit) {
          return { ...guess, matchedGroups: [] };
        }
        try {
          const result = await searchGroupsByIntent(
            { artist: guess.artist, title: guess.title, year: guess.year },
            VALIDATION_GROUP_LIMIT,
          );
          const validated = result.groups.length > 0;
          logEvent('scan', requestId, validated
            ? 'Vision guess validated against MusicBrainz'
            : 'Vision guess did NOT validate — no release group matched', {
            guess: `${guess.artist} - ${guess.title}`,
            confidence: guess.confidence,
            matchCount: result.groups.length,
            top: result.groups[0] ? `${result.groups[0].artist} - ${result.groups[0].title}` : undefined,
          });
          return { ...guess, validated, matchedGroups: result.groups };
        } catch (err) {
          logWarn('scan', requestId, 'Vision guess validation search failed — leaving it unchecked', {
            guess: `${guess.artist} - ${guess.title}`,
            error: String(err),
          });
          return { ...guess, matchedGroups: [] };
        } finally {
          searching.checked += 1;
          onProgress(searching);
        }
      }),
    );

    // Nothing matched, so look once for albums like the best guess.
    const [best] = validatedGuesses;
    if (best?.validated === false && !validatedGuesses.some((guess) => guess.validated)) {
      onProgress({ ...searching, loosening: true });
      try {
        best.similarGroups = await searchSimilarGroups({ artist: best.artist, title: best.title, year: best.year });
        logEvent('scan', requestId, 'Looser search for the best guess', { matchCount: best.similarGroups.length });
      } catch (err) {
        logWarn('scan', requestId, 'Looser search failed', { error: String(err) });
      }
    }

    return {
      vision: {
        guesses: validatedGuesses,
        suggestedQuery: `${topGuess.artist} ${topGuess.title}`,
      },
    };
  } catch (err) {
    logWarn('scan', requestId, 'Vision-assisted identification failed', { error: String(err) });
    return {};
  }
}
