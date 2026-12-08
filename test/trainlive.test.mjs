// Ett bokat tåg som står still: kortet ska säga det, aldrig "Framme" för tidigt.
// Fallet: tåg 535 Stockholm C–Malmö C, 8 dec 2026, olycka efter Alvesta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trainLive } from '../lib/trainLive.mjs';
import { withAnchorLive } from '../lib/ticket.mjs';
import { nextStep } from '../lib/tripStep.mjs';

const stops535 = (arrivedLund = false) => [
  { name: 'Stockholm C', track: '12a', passed: true, departure: { scheduled: '13:25', actual: '13:25' } },
  { name: 'Norrköping C', passed: true, arrival: { scheduled: '14:40', actual: '14:42' }, departure: { scheduled: '14:41', actual: '14:43' } },
  { name: 'Alvesta', passed: true, arrival: { scheduled: '16:30', actual: '16:29' }, departure: { scheduled: '16:31', actual: '16:32' } },
  {
    name: 'Hässleholm',
    passed: arrivedLund,
    deviation: ['Invänta tid', 'Olycka'],
    arrival: { scheduled: '17:11', ...(arrivedLund ? { actual: '19:30' } : {}) },
    departure: { scheduled: '17:12', ...(arrivedLund ? { actual: '19:31' } : {}) },
  },
  {
    name: 'Lund C',
    passed: arrivedLund,
    deviation: arrivedLund ? [] : ['Ingen påstigning.', 'Invänta tid', 'Olycka'],
    arrival: { scheduled: '17:40', ...(arrivedLund ? { actual: '20:05' } : {}) },
    departure: { scheduled: '17:40' },
  },
  { name: 'Malmö C', deviation: ['Invänta tid', 'Olycka'], arrival: { scheduled: '17:53' } },
];

test('Invänta tid och Olycka före avstigningen: ny tid saknas, orsaken är olyckan', () => {
  const live = trainLive(stops535(), 'Stockholm Centralstation', 'Lund C');
  assert.equal(live.departed, true);
  assert.equal(live.arrived, false);
  assert.equal(live.unknown, true);
  assert.equal(live.reason, 'Olycka');
  assert.equal(live.where, 'Alvesta');
  assert.equal(live.arrRt, '');
});

test('framme först när Trafikverket har en faktisk ankomst', () => {
  const live = trainLive(stops535(true), 'Stockholm C', 'Lund C');
  assert.equal(live.arrived, true);
  assert.equal(live.unknown, false);
  assert.equal(live.reason, '');
  assert.equal(live.arrRt, '20:05');
});

const D = '2026-12-08';
const P = (name, time) => ({ name, time, rtTime: '', track: '', date: D });
const saved = {
  dep: '13:25',
  arr: '17:40',
  depDate: D,
  arrDate: D,
  minutes: 255,
  changes: 0,
  legs: [{ kind: 'ride', mode: 'train', line: 'Tåg 535', direction: 'Lund C', anchor: true, from: P('Stockholm C', '13:25'), to: P('Lund C', '17:40'), minutes: 255, cancelled: false }],
};
const at = (hhmm) => new Date(`${D}T${hhmm}:00`).getTime();

test('stoppat tåg: "ny tid saknas" i stället för en nedräkning, och aldrig "Framme" efter tidtabellen', () => {
  const trip = withAnchorLive(saved, trainLive(stops535(), 'Stockholm C', 'Lund C'));
  const s1 = nextStep(trip, at('17:12'));
  assert.equal(s1.kind, 'riding');
  assert.equal(s1.unknown, true);
  const s2 = nextStep(trip, at('18:08'));
  assert.equal(s2.kind, 'riding');
  assert.equal(s2.unknown, true);
  assert.equal(s2.overdue, true);
  assert.equal(s2.offIn, 0);
});

test('tiden har gått men tåget har inte kommit, utan avvikelse: inte framme än', () => {
  const stops = stops535().map((s) => ({ ...s, deviation: [] }));
  const trip = withAnchorLive(saved, trainLive(stops, 'Stockholm C', 'Lund C'));
  const s = nextStep(trip, at('17:50'));
  assert.equal(s.kind, 'riding');
  assert.equal(s.overdue, true);
  assert.equal(s.unknown, undefined);
});

test('när tåget har kommit blir det Framme', () => {
  const trip = withAnchorLive(saved, trainLive(stops535(true), 'Stockholm C', 'Lund C'));
  assert.equal(nextStep(trip, at('19:00')).kind, 'riding');
  assert.equal(nextStep(trip, at('20:06')).kind, 'done');
});

test('utan livedata räknas tidtabellen som förut', () => {
  assert.equal(nextStep(saved, at('18:08')).kind, 'done');
});

test('kortad resa: Lund inställt, tåget slutar i Hässleholm', () => {
  const stops = stops535().map((s) => (s.name === 'Lund C' || s.name === 'Malmö C' ? { ...s, cancelled: true, deviation: ['Inställt'] } : { ...s, deviation: [] }));
  const live = trainLive(stops, 'Stockholm C', 'Lund C');
  assert.equal(live.endsAt, 'Hässleholm');
  assert.equal(live.cancelled, false);
  // Inställt redan vid påstigningen är inställt.
  assert.equal(trainLive(stops.map((s) => ({ ...s, cancelled: true })), 'Stockholm C', 'Lund C').cancelled, true);
});

test('ersättningsbuss: bytet görs på stationen före', () => {
  const stops = stops535().map((s) => (s.name === 'Lund C' ? { ...s, deviation: ['Ersätts av buss'] } : { ...s, deviation: [] }));
  assert.equal(trainLive(stops, 'Stockholm C', 'Lund C').busFrom, 'Hässleholm');
});
