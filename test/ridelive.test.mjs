// Buss och T-bana i en sparad resa följs live; flyget följs till landning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineNumber, pickRideTrip, ridesToFollow, rideLiveFromTrip } from '../lib/rideLive.mjs';
import { pickArrival, landing } from '../lib/flightLive.mjs';

test('linjens nummer', () => {
  assert.equal(lineNumber('Buss 144'), '144');
  assert.equal(lineNumber('Tunnelbana 14'), '14');
  assert.equal(lineNumber('Buss 6B'), '6B');
  assert.equal(lineNumber('Spårvagn 7'), '7');
});

test('turen på tavlan: samma linje och samma ordinarie avgång', () => {
  const deps = [
    { line: 'Buss 144', _designation: '144', _scheduledLocal: '2026-12-08T08:02', tripId: 'a', tripDate: '2026-12-08' },
    { line: 'Buss 144', _designation: '144', _scheduledLocal: '2026-12-08T08:12', tripId: 'b', tripDate: '2026-12-08' },
    { line: 'Buss 143', _designation: '143', _scheduledLocal: '2026-12-08T08:12', tripId: 'c', tripDate: '2026-12-08' },
  ];
  assert.deepEqual(pickRideTrip(deps, '2026-12-08T08:12', 'Buss 144'), { id: 'b', date: '2026-12-08' });
  assert.equal(pickRideTrip(deps, '2026-12-08T08:13', 'Buss 144'), null);
});

test('följ den närmaste delen och nästa, från en halvtimme före', () => {
  const ms = (p) => new Date(`2026-12-08T${p.time}:00`).getTime();
  const R = (a, b, id = '1') => ({ kind: 'ride', mode: 'bus', line: 'Buss 1', from: { id, time: a }, to: { time: b } });
  const rides = [R('08:12', '08:22'), R('08:28', '08:46'), R('09:00', '09:10')];
  assert.deepEqual(ridesToFollow(rides, ms({ time: '07:30' }), ms), []);
  assert.deepEqual(ridesToFollow(rides, ms({ time: '07:50' }), ms), [0, 1]);
  rides[0].live = { arrived: true };
  assert.deepEqual(ridesToFollow(rides, ms({ time: '08:25' }), ms), [1, 2]);
});

test('bussen är framme när väntad tid har passerat, även utan faktisk tid', () => {
  const leg = { from: { name: 'Herrängens gård', id: '1' }, to: { name: 'Fruängen', id: '2' } };
  const stops = [
    { name: 'Herrängens gård (Stockholm)', areaId: '1', passed: true, departure: { scheduled: '08:12' } },
    { name: 'Fruängen T-bana', areaId: '2', passed: true, arrival: { scheduled: '08:22' } },
  ];
  const live = rideLiveFromTrip(stops, leg);
  assert.equal(live.departed, true);
  assert.equal(live.arrived, true);
});

test('flyget på ankomsttavlan och landningen', () => {
  const flights = [
    { flightId: 'SK1415', scheduledAt: '2026-12-07T10:05' },
    { flightId: 'SK1415', scheduledAt: '2026-12-08T10:05', scheduledTime: '10:05', newTime: '10:20', done: false },
  ];
  const g = pickArrival(flights, 'SK1415', '2026-12-08T08:40');
  assert.equal(g.scheduledAt, '2026-12-08T10:05');
  assert.deepEqual(landing(g), { arrSched: '10:05', arrDate: '2026-12-08', arrRt: '10:20', arrived: false, landCancelled: false });
});
