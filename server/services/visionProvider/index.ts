import { Jimp } from 'jimp';
import { getLiveConfig } from '../../liveConfig.js';
import { logEvent, logWarn } from '../../logger.js';

export interface VisionScanResult {
  artist: string;
  title: string;
  year?: string;
  genre?: string;
  confidence: number;
}

/** Why a provider gave no answer. Safe to show an admin: never holds a key or a raw response. */
export interface ProviderFailure {
  provider: 'Gemini' | 'OpenRouter';
  model: string;
  reason: string;
}

export interface VisionIdentifyResult {
  /** False when the AI determined the photo does not show a record sleeve at all. */
  isAlbumCover: boolean;
  /** Candidate identifications, sorted by confidence descending. Empty when isAlbumCover is false. */
  guesses: VisionScanResult[];
  /** What the AI could read on the sleeve, largest print first. Left out when it read nothing. */
  sleeveText?: string[];
  /** True when no AI provider replied at all, so the scan shouldn't cost the user anything. */
  noProviderAnswered?: true;
  /** Set alongside noProviderAnswered. */
  failures?: ProviderFailure[];
}

const MAX_WIDTH = 1024;
const DEFAULT_MAX_GUESSES = 5;
const DEFAULT_MIN_GUESSES = 3;
/** Enough for the names on any sleeve, without copying out a track list. */
const MAX_TEXT_LINES = 8;
const REQUEST_TIMEOUT_MS = 10000;
const SCOPE = 'vision';

class ProviderHttpError extends Error {
  constructor(
    message: string,
    readonly reason: string,
  ) {
    super(message);
  }
}

/** "HTTP 404 NOT_FOUND": the status plus the provider's own short code, never its message, which can quote a key. */
function httpReason(status: number, bodyText: string): string {
  try {
    const { error } = JSON.parse(bodyText) as {
      error?: { status?: unknown; code?: unknown; metadata?: { error_type?: unknown } };
    };
    const code = [error?.status, error?.code, error?.metadata?.error_type].find((value) => typeof value === 'string' && /^\w{1,60}$/.test(value));
    if (code) return `HTTP ${status} ${code}`;
  } catch {
    // Not JSON; the status alone will do.
  }
  return `HTTP ${status}`;
}

function failureReason(err: unknown): string {
  if (err instanceof ProviderHttpError) return err.reason;
  if (err instanceof Error && err.name === 'TimeoutError') return 'Timed out';
  return err instanceof TypeError ? 'Network error' : 'Unexpected error';
}

function clampGuessLimits(rawMin: number, rawMax: number): { min: number; max: number } {
  const max = Math.min(10, Math.max(1, rawMax));
  const min = Math.min(max, Math.max(1, rawMin));
  return { min, max };
}

function getGuessLimits() {
  const configuredMax = Number(process.env.VISION_MAX_GUESSES ?? DEFAULT_MAX_GUESSES);
  const configuredMin = Number(process.env.VISION_MIN_GUESSES ?? DEFAULT_MIN_GUESSES);
  return clampGuessLimits(configuredMin, configuredMax);
}

function buildPrompt(minGuesses: number, maxGuesses: number) {
  return (
    'You are analyzing a single photo to identify a vinyl record sleeve (front or back album cover art). ' +
    'First decide whether the photo actually shows a vinyl/album record sleeve. If it does NOT — for example ' +
    'it shows a person, an animal, a random object, or anything else that is not album cover art — set ' +
    '"isAlbumCover" to false and return an empty "guesses" array. Do not invent an artist or title for a ' +
    'non-album photo, no matter how tempting; a wrong guess wastes the user\'s limited daily scan allowance. ' +
    'If it DOES show a record sleeve, set "isAlbumCover" to true. Then, before deciding which album it is, copy ' +
    `the printed text into "sleeveText": up to ${MAX_TEXT_LINES} lines, largest print first, leaving out track ` +
    'lists and small print. Copy exactly what is printed, including numbers and numerals ("VI" is not "V"), even ' +
    'if it is not an album you know. Use an empty array when nothing is readable. ' +
    'Only then fill "guesses" with a JSON array of ' +
    `candidate identifications, sorted by confidence descending, with at least ${minGuesses} guesses when ` +
    `possible and up to ${maxGuesses} guesses if uncertain. Each guess must include artist name, album title, ` +
    'and confidence (0 to 1). Trust the printed text over your memory: when it gives a title, your most confident ' +
    'guess must be that exact title, not a similar album you know better, because the album may be newer than ' +
    'anything you know. When it does not, go by the artwork. If you can determine the release year or genre, include them. Ignore background ' +
    'objects — focus only on the record sleeve itself.'
  );
}

function buildResultSchema(maxGuesses: number) {
  return {
    type: 'object',
    properties: {
      isAlbumCover: { type: 'boolean' },
      // An answer is written in this order, so this has to come before the guesses to influence them.
      sleeveText: { type: 'array', maxItems: MAX_TEXT_LINES, items: { type: 'string' } },
      guesses: {
        type: 'array',
        maxItems: maxGuesses,
        items: {
          type: 'object',
          properties: {
            artist: { type: 'string' },
            title: { type: 'string' },
            year: { type: 'string' },
            genre: { type: 'string' },
            confidence: { type: 'number' },
          },
          required: ['artist', 'title', 'confidence'],
        },
      },
    },
    required: ['isAlbumCover', 'sleeveText', 'guesses'],
  };
}

/**
 * Resizes `imageBuffer` to a max width of 1024px (preserving aspect ratio,
 * only ever downscaling) and re-encodes as JPEG, to control both request
 * latency and provider token cost.
 */
async function resizeForVision(imageBuffer: Buffer): Promise<Buffer> {
  const image = await Jimp.fromBuffer(imageBuffer);
  if (image.bitmap.width > MAX_WIDTH) {
    image.resize({ w: MAX_WIDTH });
  }
  return image.getBuffer('image/jpeg');
}

/**
 * Parses a provider's raw JSON-string reply into a normalized result.
 *
 * Expects the `{ isAlbumCover, sleeveText, guesses }` shape the schema now requests, but
 * defensively also accepts a bare guesses array or a single bare guess
 * object (the old contract) so a model that ignores the schema still
 * degrades to "treat as an album cover" rather than silently dropping
 * guesses. Only an explicit `isAlbumCover: false` is treated as a decline —
 * anything else defaults to true, since falsely declining a real sleeve
 * photo is worse than an unnecessary search.
 */
function parseResults(raw: string | undefined, requestId: string, provider: string, maxGuesses: number): VisionIdentifyResult {
  const ambiguous: VisionIdentifyResult = { isAlbumCover: true, guesses: [] };

  if (!raw) {
    logWarn(SCOPE, requestId, `${provider} returned an empty response body`);
    return ambiguous;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;

    let isAlbumCover = true;
    let rawGuesses: unknown;
    let sleeveText: string[] = [];
    if (Array.isArray(parsed)) {
      rawGuesses = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as { isAlbumCover?: unknown; sleeveText?: unknown; guesses?: unknown };
      if (typeof obj.isAlbumCover === 'boolean') {
        isAlbumCover = obj.isAlbumCover;
      }
      if (Array.isArray(obj.sleeveText)) {
        sleeveText = obj.sleeveText.filter((line) => typeof line === 'string').map((line) => line.trim()).filter(Boolean);
      }
      rawGuesses = Array.isArray(obj.guesses) ? obj.guesses : [parsed];
    } else {
      rawGuesses = [];
    }

    if (!isAlbumCover) {
      logEvent(SCOPE, requestId, `${provider} determined the photo is not a record sleeve`);
      return { isAlbumCover: false, guesses: [] };
    }

    const candidates = (rawGuesses as Array<Partial<VisionScanResult>>) ?? [];
    const cleaned = candidates
      .filter((candidate) => typeof candidate.artist === 'string' && typeof candidate.title === 'string')
      .map((candidate) => ({
        artist: candidate.artist!.trim(),
        title: candidate.title!.trim(),
        year: typeof candidate.year === 'string' ? candidate.year : undefined,
        genre: typeof candidate.genre === 'string' ? candidate.genre : undefined,
        confidence:
          typeof candidate.confidence === 'number'
            ? Math.max(0, Math.min(1, candidate.confidence))
            : 0,
      }))
      .filter((candidate) => candidate.artist.length > 0 && candidate.title.length > 0);

    if (cleaned.length === 0) {
      return ambiguous;
    }

    const deduped = new Map<string, VisionScanResult>();
    for (const candidate of cleaned) {
      const key = `${candidate.artist.toLowerCase()}::${candidate.title.toLowerCase()}`;
      const existing = deduped.get(key);
      if (!existing || candidate.confidence > existing.confidence) {
        deduped.set(key, candidate);
      }
    }

    return {
      isAlbumCover: true,
      guesses: Array.from(deduped.values())
        .sort((a, b) => b.confidence - a.confidence)
        .slice(0, maxGuesses),
      ...(sleeveText.length > 0 && { sleeveText }),
    };
  } catch {
    logWarn(SCOPE, requestId, `${provider} response was not valid JSON`, { raw: raw.slice(0, 300) });
    return ambiguous;
  }
}

async function identifyWithGemini(imageBuffer: Buffer, requestId: string): Promise<VisionIdentifyResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { isAlbumCover: true, guesses: [] };
  const { min, max } = getGuessLimits();
  const prompt = buildPrompt(min, max);
  const resultSchema = buildResultSchema(max);

  const model = getLiveConfig().geminiModel;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inlineData: { mimeType: 'image/jpeg', data: imageBuffer.toString('base64') } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: resultSchema,
      },
    }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '<failed to read response body>');
    throw new ProviderHttpError(
      `Gemini vision request failed: model=${model} status=${res.status} ${res.statusText} body=${bodyText.slice(0, 500)}`,
      httpReason(res.status, bodyText),
    );
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return parseResults(data.candidates?.[0]?.content?.parts?.[0]?.text, requestId, 'Gemini', max);
}

/** Strict mode needs every field listed and nothing extra, so optional fields may be null instead. */
function strictResultSchema(maxGuesses: number) {
  const schema = buildResultSchema(maxGuesses);
  const guess = schema.properties.guesses.items;
  const optionalText = { type: ['string', 'null'] };
  return {
    ...schema,
    additionalProperties: false,
    properties: {
      ...schema.properties,
      guesses: {
        ...schema.properties.guesses,
        items: {
          ...guess,
          properties: { ...guess.properties, year: optionalText, genre: optionalText },
          required: Object.keys(guess.properties),
          additionalProperties: false,
        },
      },
    },
  };
}

interface OpenRouterError {
  code?: number;
}

async function identifyWithOpenRouter(imageBuffer: Buffer, requestId: string, model: string): Promise<VisionIdentifyResult> {
  const { min, max } = getGuessLimits();

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: buildPrompt(min, max) },
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${imageBuffer.toString('base64')}`, detail: 'high' },
            },
          ],
        },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'vinyl_identification', strict: true, schema: strictResultSchema(max) },
      },
      // Not "none": some models insist on a little reasoning and would reject the request.
      reasoning: { effort: 'low' },
      // Only providers that honour the schema and don't collect the photos.
      provider: { require_parameters: true, data_collection: 'deny' },
    }),
  });

  const bodyText = await res.text();
  const fail = (reason: string) =>
    new ProviderHttpError(
      `OpenRouter vision request failed: model=${model} status=${res.status} ${res.statusText} body=${bodyText.slice(0, 500)}`,
      reason,
    );
  if (!res.ok) throw fail(httpReason(res.status, bodyText));

  const data = JSON.parse(bodyText) as {
    error?: OpenRouterError;
    choices?: Array<{ error?: OpenRouterError; message?: { content?: string } }>;
  };
  const choice = data.choices?.[0];
  // OpenRouter reports failures that happen mid-answer inside a 200 response.
  const error = data.error ?? choice?.error;
  if (error) throw fail(httpReason(error.code ?? res.status, JSON.stringify({ error })));
  if (!choice?.message?.content) throw fail('Empty answer');
  return parseResults(choice.message.content, requestId, 'OpenRouter', max);
}

/**
 * Identifies the single vinyl sleeve in `imageBuffer` using an AI vision
 * provider. Tries Gemini first, falls back to OpenRouter when Gemini merely
 * fails or comes back ambiguous (isAlbumCover true but no guesses) — but
 * NOT when Gemini gives a definitive "this isn't a record sleeve" answer,
 * since that's a useful result in its own right, not a failure to recover
 * from. Never throws — returns an ambiguous result when both providers fail
 * or neither API key is configured, so callers can treat this as a plain
 * "no suggestion" signal.
 *
 * `requestId` ties every log line here back to the originating /api/scan
 * request — pass the same id you're already logging with in the caller.
 * `onRetry` hears why the first provider wasn't enough, if a second has to be asked.
 *
 * NOTE: Gemini's exact request/response envelope below is based on the
 * long-documented `generateContent` REST shape (contents/parts/inlineData,
 * generationConfig.responseSchema). This could not be reliably re-confirmed
 * against live docs during design — verify against
 * https://ai.google.dev/gemini-api/docs/image-understanding if calls start
 * failing unexpectedly.
 */
export async function identifyVinyl(
  imageBuffer: Buffer,
  requestId = 'unknown',
  onRetry: (failure: ProviderFailure) => void = () => {},
): Promise<VisionIdentifyResult> {
  const ambiguous: VisionIdentifyResult = { isAlbumCover: true, guesses: [] };
  const failures: ProviderFailure[] = [];
  const noAnswer: VisionIdentifyResult = { ...ambiguous, noProviderAnswered: true, failures };
  const { geminiModel, openRouterModel } = getLiveConfig();
  let answered = false;

  let resized: Buffer;
  try {
    resized = await resizeForVision(imageBuffer);
    logEvent(SCOPE, requestId, 'Image resized for vision providers', {
      originalBytes: imageBuffer.length,
      resizedBytes: resized.length,
    });
  } catch (err) {
    logWarn(SCOPE, requestId, 'Failed to resize image for vision providers', { error: String(err) });
    return noAnswer;
  }

  if (process.env.GEMINI_API_KEY) {
    const startedAt = Date.now();
    try {
      const geminiResult = await identifyWithGemini(resized, requestId);
      answered = true;
      logEvent(SCOPE, requestId, 'Gemini call complete', {
        ms: Date.now() - startedAt,
        isAlbumCover: geminiResult.isAlbumCover,
        resultCount: geminiResult.guesses.length,
        top: geminiResult.guesses[0],
        sleeveText: geminiResult.sleeveText,
      });
      if (!geminiResult.isAlbumCover || geminiResult.guesses.length > 0) return geminiResult;
    } catch (err) {
      failures.push({ provider: 'Gemini', model: geminiModel, reason: failureReason(err) });
      logWarn(SCOPE, requestId, 'Gemini call failed', { ms: Date.now() - startedAt, error: String(err) });
    }
  } else {
    failures.push({ provider: 'Gemini', model: geminiModel, reason: 'No API key' });
    logEvent(SCOPE, requestId, 'Gemini skipped — GEMINI_API_KEY not configured');
  }

  if (process.env.OPENROUTER_API_KEY) {
    if (process.env.GEMINI_API_KEY) onRetry(failures[0] ?? { provider: 'Gemini', model: geminiModel, reason: 'No guesses' });
    const startedAt = Date.now();
    try {
      const openRouterResult = await identifyWithOpenRouter(resized, requestId, openRouterModel);
      answered = true;
      logEvent(SCOPE, requestId, 'OpenRouter call complete', {
        ms: Date.now() - startedAt,
        isAlbumCover: openRouterResult.isAlbumCover,
        resultCount: openRouterResult.guesses.length,
        top: openRouterResult.guesses[0],
        sleeveText: openRouterResult.sleeveText,
      });
      if (!openRouterResult.isAlbumCover || openRouterResult.guesses.length > 0) return openRouterResult;
    } catch (err) {
      failures.push({ provider: 'OpenRouter', model: openRouterModel, reason: failureReason(err) });
      logWarn(SCOPE, requestId, 'OpenRouter call failed', { ms: Date.now() - startedAt, error: String(err) });
    }
  } else {
    failures.push({ provider: 'OpenRouter', model: openRouterModel, reason: 'No API key' });
    logEvent(SCOPE, requestId, 'OpenRouter skipped — OPENROUTER_API_KEY not configured');
  }

  logEvent(SCOPE, requestId, 'No provider produced a usable result');
  return answered ? ambiguous : noAnswer;
}
