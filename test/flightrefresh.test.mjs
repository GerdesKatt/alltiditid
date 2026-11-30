import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flightCacheSeconds, isFlightPeak } from '../lib/flightRefresh.mjs';

test('natt, lugnt, vanligt och rusning', () => {
  assert.equal(flightCacheSeconds(2), 1800);
  assert.equal(flightCacheSeconds(5), 900);
  assert.equal(flightCacheSeconds(22), 900);
  assert.equal(flightCacheSeconds(12), 600);
  assert.equal(flightCacheSeconds(7), 300);
  assert.equal(flightCacheSeconds(17), 300);
  assert.equal(isFlightPeak(9), false);
});

test('en tavla hela dygnet ryms ungefär i kvoten', () => {
  let calls = 0;
  for (let h = 0; h < 24; h++) calls += 3600 / flightCacheSeconds(h);
  assert.ok(calls <= 155, `${calls} anrop`);
});

test('rusningen blir glesare om dygnets anrop går för fort', () => {
  assert.equal(flightCacheSeconds(7, { used: 40, limit: 150, dayFraction: 0.25 }), 300);
  assert.equal(flightCacheSeconds(7, { used: 90, limit: 150, dayFraction: 0.25 }), 600);
  assert.equal(flightCacheSeconds(7, { used: null, limit: 150, dayFraction: 0.25 }), 300);
});
