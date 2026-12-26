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

function aiResponse(answer: unknown): Response {
  return jsonResponse({ choices: [{ message: { content: JSON.stringify(answer) } }] });
}

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.VISION_MAX_GUESSES;
});

test('asks OpenRouter once and nobody else, even with an old Gemini key around', async () => {
  process.env.GEMINI_API_KEY = 'left-over-key';
  const hosts: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    hosts.push(new URL(urlOf(input)).host);
    return aiResponse({ isAlbumCover: true, guesses: [{ artist: 'Radiohead', title: 'OK Computer', confidence: 0.8 }] });
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.deepEqual(hosts, ['openrouter.ai']);
  assert.equal(result.guesses[0]?.title, 'OK Computer');
});

test('returns an ambiguous (isAlbumCover true, no guesses) result when the AI fails', async () => {
  globalThis.fetch = (async () => jsonResponse({ error: 'boom' }, 500)) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(result.isAlbumCover, true);
  assert.deepEqual(result.guesses, []);
  assert.equal(result.noProviderAnswered, true);
});

test('says why the AI failed, without repeating anything secret', async () => {
  globalThis.fetch = (async () =>
    jsonResponse({ error: { code: 402, message: 'Key sk-abc is out of credits', metadata: { error_type: 'payment_required' } } }, 402)) as typeof fetch;

  const { failures } = await identifyVinyl(fixtureBuffer);

  assert.deepEqual(failures, [{ provider: 'OpenRouter', model: 'openai/gpt-6-luna', reason: 'HTTP 402 payment_required' }]);
});

test('tells a timeout and a network failure apart', async () => {
  const reasonFor = async (error: Error) => {
    globalThis.fetch = (async () => { throw error; }) as typeof fetch;
    return (await identifyVinyl(fixtureBuffer)).failures?.map((f) => f.reason);
  };
  assert.deepEqual(await reasonFor(new DOMException('timed out', 'TimeoutError')), ['Timed out']);
  assert.deepEqual(await reasonFor(new TypeError('fetch failed')), ['Network error']);
});

test('logs the response status and body when the AI returns a non-2xx status', async () => {
  globalThis.fetch = (async () =>
    jsonResponse({ error: { message: 'Your organization must be verified to use this model.' } }, 403)) as typeof fetch;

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

  const warning = warnings.find((line) => line.includes('OpenRouter call failed'));
  assert.ok(warning?.includes('403'), 'the log should include the status code');
  assert.ok(warning?.includes('verified'), 'the log should include the response body');
});

test('returns an ambiguous result and makes no network calls when no API key is configured', async () => {
  delete process.env.OPENROUTER_API_KEY;

  let fetchCalled = false;
  globalThis.fetch = (async () => {
    fetchCalled = true;
    return jsonResponse({});
  }) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(result.noProviderAnswered, true);
  assert.deepEqual(result.failures?.map((f) => f.reason), ['No API key']);
  assert.equal(fetchCalled, false);
});

test('returns multiple guesses sorted by confidence and capped by VISION_MAX_GUESSES', async () => {
  process.env.VISION_MAX_GUESSES = '3';

  globalThis.fetch = (async () => aiResponse({
    isAlbumCover: true,
    guesses: [
      { artist: 'Queens of the Stone Age', title: 'Rated R', confidence: 1.0 },
      { artist: 'Queens of the Stone Age', title: 'Songs for the Deaf', confidence: 0.92 },
      { artist: 'Queens of the Stone Age', title: 'Lullabies to Paralyze', confidence: 0.61 },
      { artist: 'Kyuss', title: 'Welcome to Sky Valley', confidence: 0.37 },
    ],
  })) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(result.guesses.length, 3);
  assert.equal(result.guesses[0]?.title, 'Rated R');
  assert.equal(result.guesses[1]?.title, 'Songs for the Deaf');
  assert.equal(result.guesses[2]?.title, 'Lullabies to Paralyze');
  assert.ok((result.guesses[0]?.confidence ?? 0) >= (result.guesses[1]?.confidence ?? 0));
  assert.ok((result.guesses[1]?.confidence ?? 0) >= (result.guesses[2]?.confidence ?? 0));
});

// ── Non-album-cover detection ───────────────────────────────────────────────

test('reports isAlbumCover: false and no guesses when the AI says the photo is not a record sleeve', async () => {
  globalThis.fetch = (async () => aiResponse({ isAlbumCover: false, guesses: [] })) as typeof fetch;
  assert.deepEqual(await identifyVinyl(fixtureBuffer), { isAlbumCover: false, guesses: [] });
});

test('an AI that answers without a guess still counts as answering', async () => {
  globalThis.fetch = (async () => aiResponse({ isAlbumCover: true, guesses: [] })) as typeof fetch;
  assert.deepEqual(await identifyVinyl(fixtureBuffer), { isAlbumCover: true, guesses: [] });
});

test('treats a bare guesses array (no isAlbumCover field) as an album cover, for robustness against schema drift', async () => {
  globalThis.fetch = (async () => aiResponse([{ artist: 'Legacy', title: 'Shape', confidence: 0.7 }])) as typeof fetch;

  const result = await identifyVinyl(fixtureBuffer);

  assert.equal(result.isAlbumCover, true);
  assert.equal(result.guesses[0]?.artist, 'Legacy');
});

// ── OpenRouter ──────────────────────────────────────────────────────────────

test('asks OpenRouter for a strict answer from providers that do not keep photos', async () => {
  let request: { url: string; auth: string | null; body: any } | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    request = {
      url: urlOf(input),
      auth: new Headers(init?.headers).get('authorization'),
      body: JSON.parse(String(init?.body)),
    };
    return aiResponse({
      isAlbumCover: true,
      guesses: [{ artist: 'Radiohead', title: 'Kid A', year: '2000', genre: null, confidence: 0.9 }],
    });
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

test('the AI must copy the printed text before it names an album', async () => {
  let body: any;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    body = JSON.parse(String(init?.body));
    return jsonResponse({ error: 'boom' }, 500);
  }) as typeof fetch;
  await identifyVinyl(fixtureBuffer);

  const { schema } = body.response_format.json_schema;
  const fields = Object.keys(schema.properties);
  assert.ok(fields.includes('sleeveText'), 'the text needs a field of its own');
  assert.ok(fields.indexOf('sleeveText') < fields.indexOf('guesses'), 'an answer is written in this order');
  assert.ok(schema.required.includes('sleeveText'));
  assert.match(body.messages[0].content[0].text, /"sleeveText"/);
});

test('the text an AI read comes back with its guesses, without blanks', async () => {
  globalThis.fetch = (async () => aiResponse({
    isAlbumCover: true,
    sleeveText: ['Grand Theft Auto VI ', '', 'The Album', 6],
    guesses: [{ artist: 'Various Artists', title: 'Grand Theft Auto VI: The Album', confidence: 0.9 }],
  })) as typeof fetch;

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
    globalThis.fetch = (async () => jsonResponse(body)) as typeof fetch;

    const result = await identifyVinyl(fixtureBuffer);

    assert.equal(result.noProviderAnswered, true);
    assert.equal(result.failures?.[0]?.reason, reason);
  });
}
