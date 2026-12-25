import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { identifyVinyl } from './index.js';

const originalFetch = globalThis.fetch;

// A minimal valid 1x1 JPEG, used as a realistic fixture for jimp to parse.
const TINY_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAf/AABEIAAQABAMBEQACEQEDEQH/xAGiAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgsQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+gEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoLEQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYnKCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/2gAMAwEAAhEDEQA/APxfr/Kc/wC/g//Z';
const fixtureBuffer = Buffer.from(TINY_JPEG_BASE64, 'base64');

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function geminiTextResponse(text: string): Response {
  return jsonResponse({ candidates: [{ content: { parts: [{ text }] } }] });
}

function openRouterTextResponse(content: string): Response {
  return jsonResponse({ choices: [{ message: { content } }] });
}

beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.VISION_MAX_GUESSES;
});

test('returns Gemini result when Gemini call succeeds', async () => {
  const calledUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    calledUrls.push(url);
    if (url.includes('generativelanguage.googleapis.com')) {
      return geminiTextResponse(JSON.stringify({
        isAlbumCover: true,
        guesses: [{ artist: 'Pink Floyd', title: 'The Dark Side of the Moon', confidence: 0.9 }],
      }));
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(result.isAlbumCover, true);
  assert.equal(result.guesses.length, 1);
  assert.equal(result.guesses[0]?.artist, 'Pink Floyd');
  assert.equal(result.guesses[0]?.title, 'The Dark Side of the Moon');
  assert.equal(
    calledUrls.some((url) => url.includes('openrouter.ai')),
    false,
  );
});

test('falls back to OpenRouter when Gemini errors', async () => {
  let openRouterCalled = false;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      return jsonResponse({ error: 'boom' }, 500);
    }
    if (url.includes('openrouter.ai')) {
      openRouterCalled = true;
      return openRouterTextResponse(JSON.stringify({
        isAlbumCover: true,
        guesses: [{ artist: 'Radiohead', title: 'OK Computer', confidence: 0.8 }],
      }));
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(openRouterCalled, true);
  assert.equal(result.guesses[0]?.artist, 'Radiohead');
  assert.equal(result.guesses[0]?.title, 'OK Computer');
});

test('returns an ambiguous (isAlbumCover true, no guesses) result when both providers fail', async () => {
  globalThis.fetch = (async () => jsonResponse({ error: 'boom' }, 500)) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(result.isAlbumCover, true);
  assert.deepEqual(result.guesses, []);
  assert.equal(result.noProviderAnswered, true);
});

test('says why a second AI is being asked, whether the first failed or had no guesses', async () => {
  const reasonFor = async (gemini: () => Response) => {
    globalThis.fetch = (async (input: RequestInfo | URL) =>
      urlOf(input).includes('generativelanguage')
        ? gemini()
        : openRouterTextResponse(JSON.stringify({ isAlbumCover: true, guesses: [{ artist: 'A', title: 'B', confidence: 1 }] }))) as typeof fetch;
    const reasons: Array<string | undefined> = [];
    await identifyVinyl(fixtureBuffer, 'test', (failure?: { reason: string }) => reasons.push(failure?.reason));
    return reasons;
  };
  assert.deepEqual(await reasonFor(() => jsonResponse({ error: { status: 'UNAVAILABLE' } }, 503)), ['HTTP 503 UNAVAILABLE']);
  assert.deepEqual(await reasonFor(() => geminiTextResponse('{"isAlbumCover":true,"guesses":[]}')), ['No guesses']);
});

test('says which provider failed and why, without repeating anything secret', async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    urlOf(input).includes('googleapis')
      ? jsonResponse({ error: { code: 404, status: 'NOT_FOUND', message: 'model gone' } }, 404)
      : jsonResponse({ error: { code: 402, message: 'Key sk-abc is out of credits', metadata: { error_type: 'payment_required' } } }, 402)) as typeof fetch;

  const { failures } = await identifyVinyl(fixtureBuffer);

  assert.deepEqual(failures, [
    { provider: 'Gemini', model: 'gemini-3.5-flash-lite', reason: 'HTTP 404 NOT_FOUND' },
    { provider: 'OpenRouter', model: 'openai/gpt-6-luna', reason: 'HTTP 402 payment_required' },
  ]);
});

test('tells a timeout and a network failure apart', async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    if (urlOf(input).includes('googleapis')) throw new DOMException('timed out', 'TimeoutError');
    throw new TypeError('fetch failed');
  }) as typeof fetch;

  const { failures } = await identifyVinyl(fixtureBuffer);
  assert.deepEqual(failures?.map((f) => f.reason), ['Timed out', 'Network error']);
});

test('logs the response status and body when a provider returns a non-2xx status', async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      return jsonResponse({ error: { message: 'The model is overloaded. Please try again later.' } }, 503);
    }
    if (url.includes('openrouter.ai')) {
      return jsonResponse({ error: { message: 'Your organization must be verified to use this model.' } }, 403);
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => {
    warnings.push(args.join(' '));
  };

  try {
    await identifyVinyl(fixtureBuffer);
  } finally {
    console.warn = originalWarn;
  }

  const geminiWarning = warnings.find((line) => line.includes('Gemini call failed'));
  const openRouterWarning = warnings.find((line) => line.includes('OpenRouter call failed'));

  assert.ok(geminiWarning?.includes('503'), 'Gemini failure log should include the status code');
  assert.ok(geminiWarning?.includes('overloaded'), 'Gemini failure log should include the response body');
  assert.ok(openRouterWarning?.includes('403'), 'OpenRouter failure log should include the status code');
  assert.ok(openRouterWarning?.includes('verified'), 'OpenRouter failure log should include the response body');
});

test('returns an ambiguous result and makes no network calls when no API keys are configured', async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;

  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    return jsonResponse({});
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(result.noProviderAnswered, true);
  assert.deepEqual(result.failures?.map((f) => f.reason), ['No API key', 'No API key']);
  assert.equal(fetchCalled, false);
});

test('returns multiple guesses sorted by confidence and capped by VISION_MAX_GUESSES', async () => {
  process.env.VISION_MAX_GUESSES = '3';

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      return geminiTextResponse(JSON.stringify({
        isAlbumCover: true,
        guesses: [
          { artist: 'Queens of the Stone Age', title: 'Rated R', confidence: 1.0 },
          { artist: 'Queens of the Stone Age', title: 'Songs for the Deaf', confidence: 0.92 },
          { artist: 'Queens of the Stone Age', title: 'Lullabies to Paralyze', confidence: 0.61 },
          { artist: 'Kyuss', title: 'Welcome to Sky Valley', confidence: 0.37 },
        ],
      }));
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(result.guesses.length, 3);
  assert.equal(result.guesses[0]?.title, 'Rated R');
  assert.equal(result.guesses[1]?.title, 'Songs for the Deaf');
  assert.equal(result.guesses[2]?.title, 'Lullabies to Paralyze');
  assert.ok((result.guesses[0]?.confidence ?? 0) >= (result.guesses[1]?.confidence ?? 0));
  assert.ok((result.guesses[1]?.confidence ?? 0) >= (result.guesses[2]?.confidence ?? 0));
});

// ── Non-album-cover detection ───────────────────────────────────────────────

test('reports isAlbumCover: false and no guesses when Gemini says the photo is not a record sleeve', async () => {
  let openRouterCalled = false;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      return geminiTextResponse(JSON.stringify({ isAlbumCover: false, guesses: [] }));
    }
    if (url.includes('openrouter.ai')) {
      openRouterCalled = true;
      return openRouterTextResponse(JSON.stringify({ isAlbumCover: true, guesses: [{ artist: 'x', title: 'y', confidence: 0.5 }] }));
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.deepEqual(result, { isAlbumCover: false, guesses: [] });
  assert.equal(openRouterCalled, false, 'a definitive non-album answer should not fall through to a second provider');
});

test('falls through to OpenRouter when Gemini is merely uncertain (no guesses but isAlbumCover true), not just on error', async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      return geminiTextResponse(JSON.stringify({ isAlbumCover: true, guesses: [] }));
    }
    if (url.includes('openrouter.ai')) {
      return openRouterTextResponse(JSON.stringify({ isAlbumCover: false, guesses: [] }));
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.deepEqual(result, { isAlbumCover: false, guesses: [] });
});

test('treats a bare guesses array (no isAlbumCover field) as an album cover, for robustness against schema drift', async () => {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = urlOf(input);
    if (url.includes('generativelanguage.googleapis.com')) {
      return geminiTextResponse(JSON.stringify([{ artist: 'Legacy', title: 'Shape', confidence: 0.7 }]));
    }
    throw new Error(`Unexpected fetch to ${url}`);
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(result.isAlbumCover, true);
  assert.equal(result.guesses[0]?.artist, 'Legacy');
});

// ── OpenRouter ──────────────────────────────────────────────────────────────

test('asks OpenRouter for a strict answer from providers that do not keep photos', async () => {
  delete process.env.GEMINI_API_KEY;
  let request: { url: string; auth: string | null; body: any } | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    request = {
      url: urlOf(input),
      auth: new Headers(init?.headers).get('authorization'),
      body: JSON.parse(String(init?.body)),
    };
    return openRouterTextResponse(JSON.stringify({
      isAlbumCover: true,
      guesses: [{ artist: 'Radiohead', title: 'Kid A', year: '2000', genre: null, confidence: 0.9 }],
    }));
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(request?.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(request?.auth, 'Bearer test-openrouter-key');
  assert.equal(request?.body.model, 'openai/gpt-6-luna');
  assert.deepEqual(request?.body.provider, { require_parameters: true, data_collection: 'deny' });
  const format = request?.body.response_format.json_schema;
  assert.equal(format.strict, true);
  // Strict mode wants every field listed, so optional ones are allowed to be null instead.
  const guess = format.schema.properties.guesses.items;
  assert.deepEqual(guess.required, Object.keys(guess.properties));
  assert.deepEqual([format.schema.additionalProperties, guess.additionalProperties], [false, false]);
  assert.deepEqual(result.guesses, [
    { artist: 'Radiohead', title: 'Kid A', year: '2000', genre: undefined, confidence: 0.9 },
  ]);
});

// ── Reading the sleeve ──────────────────────────────────────────────────────

/** What each provider was sent, with the first one failing so that both are asked. */
async function requestsToBoth() {
  const bodies: any[] = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return jsonResponse({ error: 'boom' }, 500);
  }) as typeof fetch;
  await identifyVinyl(fixtureBuffer);
  const [gemini, openRouter] = bodies;
  return [
    { schema: gemini.generationConfig.responseSchema, prompt: gemini.contents[0].parts[0].text },
    { schema: openRouter.response_format.json_schema.schema, prompt: openRouter.messages[0].content[0].text },
  ];
}

test('both AIs must copy the printed text before they name an album', async () => {
  for (const { schema, prompt } of await requestsToBoth()) {
    const fields = Object.keys(schema.properties);
    assert.ok(fields.includes('sleeveText'), 'the text needs a field of its own');
    assert.ok(fields.indexOf('sleeveText') < fields.indexOf('guesses'), 'an answer is written in this order');
    assert.ok(schema.required.includes('sleeveText'));
    assert.match(prompt, /"sleeveText"/);
  }
});

test('the text an AI read comes back with its guesses, without blanks', async () => {
  globalThis.fetch = (async () => geminiTextResponse(JSON.stringify({
    isAlbumCover: true,
    sleeveText: ['Grand Theft Auto VI ', '', 'The Album', 6],
    guesses: [{ artist: 'Various Artists', title: 'Grand Theft Auto VI: The Album', confidence: 0.9 }],
  }))) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);
  assert.deepEqual(result.sleeveText, ['Grand Theft Auto VI', 'The Album']);
  assert.equal(result.guesses[0]?.title, 'Grand Theft Auto VI: The Album');
});

for (const [name, body, reason] of [
  ['an error', { error: { code: 502, message: 'down', metadata: { error_type: 'provider_unavailable' } } }, 'HTTP 502 provider_unavailable'],
  ['an error in the choice', { choices: [{ finish_reason: 'error', error: { code: 429, message: 'slow down' } }] }, 'HTTP 429'],
  ['an empty answer', { choices: [{ finish_reason: 'length', message: { content: '' } }] }, 'Empty answer'],
] as const) {
  test(`treats ${name} inside a successful OpenRouter response as a failure`, async () => {
    delete process.env.GEMINI_API_KEY;
    globalThis.fetch = (async () => jsonResponse(body)) as typeof fetch;

    const result = await identifyVinyl(fixtureBuffer);

    assert.equal(result.noProviderAnswered, true);
    assert.equal(result.failures?.find((f) => f.provider === 'OpenRouter')?.reason, reason);
  });
}
