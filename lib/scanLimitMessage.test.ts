import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scanLimitMessage } from './scanLimitMessage.js';

test('explains why there is a limit, when it resets and what still works', () => {
  let resetAt: Date | undefined;
  const message = scanLimitMessage(new Date('2026-12-31T18:30:00Z'), (date) => {
    resetAt = date;
    return '00:00';
  });
  assert.equal(resetAt?.toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(
    message,
    "You've used today's AI scans. Each one costs money to run, so there's a daily limit. It resets at 00:00. You can still search by hand.",
  );
});
