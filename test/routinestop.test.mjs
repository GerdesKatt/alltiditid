// Ren startskärm: frågan "Lägg den överst?" först efter samma hållplats ungefär samma tid två dagar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routineStop } from '../lib/routineStop.mjs';
import { stockholmHour } from '../lib/sweTime.mjs';

// Fredag 07:30 svensk tid (06:30 UTC i december).
const now = Date.parse('2026-12-04T06:30:00Z');
const at = (daysAgo, hoursOffset = 0) => {
  const t = now - daysAgo * 86_400_000 + hoursOffset * 3_600_000;
  return { t, h: stockholmHour(t) };
};
const v = (id, n, daysAgo, hoursOffset = 0) => ({ id, n, ...at(daysAgo, hoursOffset) });

test('en dag räcker inte: förstagångsanvändaren får den allmänna skärmen', () => {
  assert.equal(routineStop([v('1', 'Odenplan', 1)], [], [], now), null);
  // Två besök samma dag är fortfarande en dag.
  assert.equal(routineStop([v('1', 'Odenplan', 1), v('1', 'Odenplan', 1, 0.5)], [], [], now), null);
});

test('två olika dagar ungefär samma tid ger förslaget', () => {
  const hit = routineStop([v('1', 'Odenplan', 1), v('1', 'Odenplan', 2, 0.5)], [], [], now);
  assert.deepEqual(hit, { id: '1', name: 'Odenplan', days: 2 });
});

test('fel tid på dygnet räknas inte: jobbhållplatsen föreslås inte på morgonen', () => {
  const visits = [v('2', 'Slussen', 1, 9), v('2', 'Slussen', 2, 9)];
  assert.equal(routineStop(visits, [], [], now), null);
  // Men på eftermiddagen samma dagar.
  assert.equal(routineStop(visits, [], [], now + 9 * 3_600_000)?.name, 'Slussen');
});

test('redan överst eller nej tack: frågar inte igen', () => {
  const visits = [v('1', 'Odenplan', 1), v('1', 'Odenplan', 2)];
  assert.equal(routineStop(visits, ['1'], [], now), null);
  assert.equal(routineStop(visits, [], ['1'], now), null);
});

test('gamla besök (över 30 dygn) räknas inte', () => {
  assert.equal(routineStop([v('1', 'Odenplan', 31), v('1', 'Odenplan', 40)], [], [], now), null);
});

test('flest dagar vinner', () => {
  const visits = [v('1', 'Odenplan', 1), v('1', 'Odenplan', 2), v('3', 'Karlberg', 1), v('3', 'Karlberg', 2), v('3', 'Karlberg', 3)];
  assert.equal(routineStop(visits, [], [], now)?.name, 'Karlberg');
});
