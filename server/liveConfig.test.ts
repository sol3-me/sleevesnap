import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { accessFor, getLiveConfig, refreshLiveConfig, resetLiveConfig, type RawLiveConfig } from './liveConfig.js';

const LIMITS = JSON.stringify({
  default: 5,
  adminLimit: 500,
  admins: ['Owner@Example.com'],
  people: { 'tester@example.com': 100 },
});

const user = (email: string, emailVerified = true) => ({ uid: email, email, emailVerified });
const load = (raw: RawLiveConfig) => refreshLiveConfig({ load: async () => raw });

afterEach(() => {
  resetLiveConfig();
  delete process.env.VISION_DAILY_LIMIT;
});

test('before anything loads, everyone gets the env limit and nobody is an admin', () => {
  process.env.VISION_DAILY_LIMIT = '7';
  const access = accessFor(user('owner@example.com'));
  assert.deepEqual(access, { limit: 7, isAdmin: false, features: { liveLookup: false, sleeveStraightening: false } });
});

test('falls back to 5 scans and the built-in model when nothing is configured', () => {
  assert.equal(accessFor(user('a@example.com')).limit, 5);
  assert.equal(getLiveConfig().geminiModel, 'gemini-3.5-flash-lite');
});

test('limits resolve per person, then admin, then default, ignoring email case', async () => {
  await load({ scan_limits: LIMITS });
  assert.equal(accessFor(user('someone@example.com')).limit, 5);
  assert.equal(accessFor(user('TESTER@example.com')).limit, 100);
  assert.equal(accessFor(user('owner@example.com')).limit, 500);
  assert.equal(accessFor(user('owner@example.com')).isAdmin, true);
  assert.equal(accessFor(user('tester@example.com')).isAdmin, false);
});

test('an unverified email gets no admin rights and no personal limit', async () => {
  await load({ scan_limits: LIMITS, live_lookup: 'admins' });
  assert.deepEqual(accessFor(user('owner@example.com', false)), {
    limit: 5,
    isAdmin: false,
    features: { liveLookup: false, sleeveStraightening: false },
  });
  assert.equal(accessFor(user('tester@example.com', false)).limit, 5);
});

test('a limit of 0 is honoured rather than treated as unset', async () => {
  await load({ scan_limits: JSON.stringify({ default: 0, people: { 'tester@example.com': 0 } }) });
  assert.equal(accessFor(user('a@example.com')).limit, 0);
  assert.equal(accessFor(user('tester@example.com')).limit, 0);
});

test('invalid values keep the last good config', async () => {
  await load({ scan_limits: LIMITS, gemini_model: 'model-x', live_lookup: 'admins' });
  const good = getLiveConfig();
  assert.equal(good.defaultLimit, 5);
  for (const bad of ['{not json', '[]', 'null', '{"default":-1}', '{"default":"lots"}', '{"admins":"owner@example.com"}', '{"people":{"a@b.c":1.5}}']) {
    await load({ scan_limits: bad, gemini_model: '../evil', live_lookup: 'sometimes' });
    assert.deepEqual(getLiveConfig(), good, `kept last good config for ${bad}`);
  }
});

test('a failed load keeps the last good config', async () => {
  await load({ scan_limits: LIMITS });
  await refreshLiveConfig({ load: async () => { throw new Error('offline'); } });
  assert.equal(accessFor(user('owner@example.com')).limit, 500);
});

test('a parameter removed from the dashboard returns to its default', async () => {
  await load({ scan_limits: LIMITS, gemini_model: 'model-x' });
  assert.equal(getLiveConfig().geminiModel, 'model-x');
  await load({});
  assert.equal(accessFor(user('owner@example.com')).isAdmin, false);
  assert.equal(getLiveConfig().geminiModel, 'gemini-3.5-flash-lite');
});

test('live lookup rollout: off hides it from admins, admins shows only them, everyone shows all', async () => {
  const seenBy = (email: string) => accessFor(user(email)).features.liveLookup;
  await load({ scan_limits: LIMITS, live_lookup: 'off' });
  assert.deepEqual([seenBy('owner@example.com'), seenBy('tester@example.com')], [false, false]);
  await load({ scan_limits: LIMITS, live_lookup: 'admins' });
  assert.deepEqual([seenBy('owner@example.com'), seenBy('tester@example.com')], [true, false]);
  await load({ scan_limits: LIMITS, live_lookup: 'everyone' });
  assert.deepEqual([seenBy('owner@example.com'), seenBy('tester@example.com')], [true, true]);
});

test('the OpenRouter model can be changed live, and only to a plain vendor/model name', async () => {
  assert.equal(getLiveConfig().openRouterModel, 'openai/gpt-6-luna');
  await load({ openrouter_model: 'anthropic/claude-haiku-5.5' });
  assert.equal(getLiveConfig().openRouterModel, 'anthropic/claude-haiku-5.5');
  for (const bad of ['gpt-6-luna', 'a/b/c', 'a/b c', '']) {
    await load({ openrouter_model: bad });
    assert.equal(getLiveConfig().openRouterModel, 'anthropic/claude-haiku-5.5', `kept the last good model for "${bad}"`);
  }
});
