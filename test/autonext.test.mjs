// Kortet utan sparad resa ("Nästa tunnelbana"): det ska börja på avgången som valdes. När man tog
// bort sin sparade resa stod annars samma "Nu · Hinner inte" kvar överst, som om den fastnat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./support/tsx-loader.mjs', import.meta.url);

const { autoNextFrom, tripFrom } = await import('../lib/myTrip.ts');
const { parseLocal } = await import('../lib/lineFormat.ts');

const dep = (id, hhmm, line = 'Tunnelbana 14', destination = 'Mörby centrum') => ({
  id,
  line,
  destination,
  transportMode: 'metro',
  expectedAt: `2026-11-29T${hhmm}:00`,
});
const board = [dep('a', '09:45'), dep('b', '09:55'), dep('c', '10:05'), dep('x', '09:46', 'Buss 173', 'Skärholmen')];
const now = parseLocal('2026-11-29T09:44:30');
const trip = tripFrom(board[0], '1', 'Fruängen');

test('börjar på den valda avgången, inte på en tidigare man inte hinner', () => {
  const list = autoNextFrom(trip, 'b', board, now, 60_000, false);
  assert.deepEqual(list.map((d) => d.id), ['b', 'c']);
});

test('valet först i listan: oförändrat', () => {
  assert.deepEqual(autoNextFrom(trip, 'a', board, now, 60_000, false).map((d) => d.id), ['a', 'b', 'c']);
});

test('utan gångtid: bara de som går om minst en minut', () => {
  const soon = parseLocal('2026-11-29T09:44:30');
  assert.deepEqual(autoNextFrom(trip, 'b', board, soon, 60_000, true).map((d) => d.id), ['b', 'c']);
});
