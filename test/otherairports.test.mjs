// Knappen "Övriga flygplatser" på Flyg: vilka som listas och hur sökningen matchar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIRPORTS, otherAirports } from '../lib/flights.mjs';

test('listar alla övriga flygplatser, men inte de i flygplatsraden', () => {
  const all = otherAirports();
  assert.equal(all.length, AIRPORTS.filter((a) => a.more).length);
  assert.ok(all.length >= 42);
  assert.ok(!all.some((a) => a.iata === 'OSL' || a.iata === 'ARN'));
  assert.equal(all[0].short, 'Alta');
});

test('söker på stad, namn och kod och tål o för ø', () => {
  assert.deepEqual(otherAirports('tromso').map((a) => a.iata), ['TOS']);
  assert.deepEqual(otherAirports('Flesland').map((a) => a.iata), ['BGO']);
  assert.deepEqual(otherAirports('svg').map((a) => a.iata), ['SVG']);
  assert.deepEqual(otherAirports('qqq'), []);
});
