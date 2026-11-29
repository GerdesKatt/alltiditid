import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anchorFromTrip, needsAccess, onwardOf, resetAccess, stationBy, withAccess } from '../lib/getThere.mjs';
import { at } from '../lib/ticket.mjs';

const pt = (name, time, date = '2026-11-29') => ({ name, time, rtTime: '', track: '', date });
const train = { kind: 'ride', mode: 'train', line: 'Snabbtåg 529', direction: 'Malmö C', operator: 'SJ', from: pt('Stockholm C', '10:23'), to: pt('Malmö C', '14:53'), minutes: 270, cancelled: false };
const planned = {
  to: 'Malmö C',
  from: 'Stockholm C',
  savedAt: 0,
  trip: { dep: '10:23', arr: '14:53', depDate: '2026-11-29', arrDate: '2026-11-29', minutes: 270, changes: 0, legs: [train] },
};

test('en tågresa sparad för hand frågar hur man tar sig dit, en gång', () => {
  assert.equal(needsAccess(planned), true);
  assert.equal(needsAccess({ ...planned, access: { kind: 'transit' } }), false);
  const bus = { ...planned, trip: { ...planned.trip, legs: [{ ...train, mode: 'bus' }] } };
  assert.equal(needsAccess(bus), false);
  const walkFirst = { ...planned, trip: { ...planned.trip, legs: [{ kind: 'walk', from: pt('Hemma', '10:00'), to: pt('Stockholm C', '10:10'), minutes: 10, meters: 800 }, train] } };
  assert.equal(needsAccess(walkFirst), false);
});

test('tåget blir en biljett som följs live, med stationens marginal', () => {
  const a = anchorFromTrip(planned.trip);
  assert.equal(a.number, '529');
  assert.equal(a.label, 'Tåg 529');
  assert.equal(a.from, 'Stockholm C');
  assert.equal(a.margin, 20);
  assert.equal(a.manual, undefined);
  assert.equal(stationBy(a), at('2026-11-29', '10:03'));
  assert.equal(stationBy(a, '10:31'), at('2026-11-29', '10:11'));
  assert.equal(anchorFromTrip({ ...planned.trip, legs: [{ ...train, line: 'Snabbtåg' }] }).manual, true);
});

test('kollektivt: resan dit läggs först, sedan tåget', () => {
  const feeder = {
    dep: '09:31',
    arr: '09:58',
    depDate: '2026-11-29',
    arrDate: '2026-11-29',
    minutes: 27,
    changes: 0,
    legs: [{ kind: 'ride', mode: 'subway', line: 'Tunnelbana 14', direction: 'Fruängen', from: pt('Mörby centrum', '09:31'), to: pt('T-Centralen', '09:58'), minutes: 27, cancelled: false }],
  };
  const next = withAccess(planned, feeder, { kind: 'transit' });
  assert.equal(next.trip.dep, '09:31');
  assert.equal(next.anchor.number, '529');
  assert.deepEqual(next.access, { kind: 'transit' });
  const rides = next.trip.legs.filter((l) => l.kind === 'ride');
  assert.equal(rides.length, 2);
  assert.equal(rides[1].anchor, true);
  assert.equal(needsAccess(next), false);
  // Ändra: tillbaka till bara tåget, och frågan kommer igen.
  const back = resetAccess(next);
  assert.equal(back.trip.dep, '10:23');
  assert.equal(back.trip.legs.length, 1);
  assert.equal(needsAccess(back), true);
});

test('bil: ingen resa dit i listan, men platserna sparas för körtiden', () => {
  const next = withAccess(planned, null, { kind: 'car', from: { lat: 59.4, lon: 18.05 }, to: { lat: 59.33, lon: 18.06 } });
  assert.equal(next.trip.dep, '10:23');
  assert.equal(next.trip.legs.length, 1);
  assert.equal(next.access.kind, 'car');
});

test('resan vidare efter tåget ligger kvar', () => {
  const onward = [
    { kind: 'walk', transfer: true, from: pt('Malmö C', '14:53'), to: pt('Malmö C', '15:00'), minutes: 7, meters: 0 },
    { kind: 'ride', mode: 'bus', line: 'Buss 5', direction: 'Västra hamnen', from: pt('Malmö C', '15:02'), to: pt('Turning Torso', '15:12'), minutes: 10, cancelled: false },
  ];
  const long = { ...planned, to: 'Turning Torso', trip: { ...planned.trip, arr: '15:12', legs: [train, ...onward] } };
  assert.equal(onwardOf(long.trip).legs.length, 2);
  const next = withAccess(long, null, { kind: 'transit' });
  assert.equal(next.trip.arr, '15:12');
  assert.equal(next.trip.legs.filter((l) => l.kind === 'ride').length, 2);
  assert.equal(onwardOf(planned.trip), null);
});
