import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromDateField, toDateField } from './dateAdded';

const at = (year: number, month: number, day: number, hour = 0, minute = 0) => new Date(year, month - 1, day, hour, minute).getTime();
const NOW = at(2026, 12, 23, 9, 30);
const ADDED = at(2026, 12, 20, 23, 45);

test('the field shows the day it was where the user is, even close to midnight', () => {
  assert.equal(toDateField(at(2026, 3, 7, 0, 1)), '2026-03-07');
  assert.equal(toDateField(at(2026, 3, 7, 23, 59)), '2026-03-07');
});

test('a chosen day is still that day when it is shown again', () => {
  for (const day of ['2026-12-22', '1994-08-29', '1962-10-05', '2024-02-29']) {
    const saved = fromDateField(day, ADDED, NOW);
    assert.equal(saved !== undefined && toDateField(saved), day);
  }
});

test('leaving the day alone keeps the exact time, so albums added together stay in order', () => {
  assert.equal(fromDateField('2026-12-20', ADDED, NOW), ADDED);
});

test('choosing today never gives a time that is still to come', () => {
  assert.equal(fromDateField('2026-12-23', ADDED, NOW), NOW);
});

test('an unfinished, impossible or future date is not saved', () => {
  for (const bad of ['', '2026-12', '2026-02-30', '2026-12-24', '0026-12-20', '1899-12-31']) {
    assert.equal(fromDateField(bad, ADDED, NOW), undefined, bad);
  }
});
