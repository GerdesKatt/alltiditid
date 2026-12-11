// Backendpanelen runda 2, "bygg allt" (9 dec 2026): de 17 punkterna som var kvar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noticesForStation, parseStationMessages } from '../lib/stationMessages.mjs';
import { crisisItems, isNational } from '../lib/crisis.mjs';
import { alertItems, effectLabel, onlySomeTrips } from '../lib/serviceAlerts.mjs';
import { causeNameMap, delayCause } from '../lib/finland.mjs';
import { sameStopArea, skippedStops } from '../lib/gtfsrt.mjs';
import { dropRenumbered, mergeSameTrains } from '../lib/trains.mjs';
import { badBody, evaluateHours } from '../lib/health.mjs';
import {
  findLocationSignature,
  retryAfterSeconds,
  sameDirection,
  skipsThisStop,
  slStateFlags,
  trainGpsFrom,
  vtOccupancy,
  withBudget,
} from '../functions/api/trafik.js';

const NOW = Date.parse('2026-12-09T12:00:00Z'); // en onsdag

test('stationsmeddelanden: bara det som rör resan och gäller nu', () => {
  const list = parseStationMessages(
    [
      { Id: '1', LocationCode: 'Cst', FreeText: 'Hissen till spår 3 är ur funktion.', StartDateTime: '2026-12-08T00:00:00Z' },
      { Id: '2', LocationCode: 'Cst', FreeText: 'Välkommen till Stockholm C' },
      { Id: '3', LocationCode: 'Cst', FreeText: 'Spår 5 avstängt', EndDateTime: '2026-12-08T00:00:00Z' },
      { Id: '4', LocationCode: 'U', FreeText: 'Ersättningsbussar avgår från läge B', Deleted: true },
      { Id: '5', LocationCode: 'U', FreeText: 'Ersättningsbussar avgår från läge B', ActiveDays: 'mån,tis' },
      { Id: '6', LocationCode: 'U', FreeText: 'Ersättningsbussar avgår från läge C', ActiveDays: 'ons' },
    ],
    NOW
  );
  assert.deepEqual(list.map((m) => m.id), ['1', '6']);
  assert.equal(noticesForStation(list, 'Cst').length, 1);
  assert.equal(noticesForStation(list, '').length, 0);
});

test('tågposition: står still mellan stationer, men bara med färsk punkt nära rutten', () => {
  const stops = [
    { lat: 59.0, lon: 18.0, passed: true },
    { lat: 59.1, lon: 18.0, passed: false },
    { lat: 59.2, lon: 18.0, passed: false },
  ];
  const now = 1_800_000_000;
  const r = trainGpsFrom({ lat: 59.05, lon: 18.0, speed: 0, at: now - 30 }, stops, now);
  assert.equal(r.standing, true);
  assert.equal(r.gps.after, 0);
  assert.equal(trainGpsFrom({ lat: 59.05, lon: 18.0, speed: 0, at: now - 900 }, stops, now), null);
  assert.equal(trainGpsFrom({ lat: 60.5, lon: 18.0, speed: 0, at: now }, stops, now), null);
  assert.equal(trainGpsFrom({ lat: 59.05, lon: 18.0, speed: 80, at: now }, stops, now).standing, undefined);
});

test('SL-tillstånd och Västtrafiks trängsel', () => {
  assert.deepEqual(slStateFlags({ state: 'NOTCALLED' }), { skips: true });
  assert.deepEqual(slStateFlags({ state: 'REPLACED' }), { replaced: true });
  assert.deepEqual(slStateFlags({ state: 'EXPECTED', journey: { prediction_state: 'UNRELIABLE' } }), { uncertain: true });
  assert.deepEqual(slStateFlags({ state: 'EXPECTED', journey: { prediction_state: 'NORMAL' } }), {});
  assert.equal(vtOccupancy({ level: 'low' }), 'seats');
  assert.equal(vtOccupancy('high'), 'full');
  assert.equal(vtOccupancy(null), '');
});

test('Krisinformation: bara resor, senaste dygnet', () => {
  const items = crisisItems(
    [
      { Identifier: 'a', Headline: 'Trafikverket avråder från resor i Norrland', Preamble: 'Kraftigt snöfall.', Published: '2026-12-09T08:00:00Z', Area: [{ Description: 'Västerbottens län' }] },
      { Identifier: 'b', Headline: 'Vattenläcka i Kalmar', Published: '2026-12-09T08:00:00Z' },
      { Identifier: 'c', Headline: 'Stormen stänger färjor', Published: '2026-12-01T08:00:00Z' },
      { Identifier: 'd', Headline: 'Halka i hela landet', Published: '2026-12-09T09:00:00Z', Area: [{ Description: 'Sverige' }] },
    ],
    NOW
  );
  assert.deepEqual(items.map((i) => i.id), ['kris:a', 'kris:d']);
  assert.equal(items[0].from, 'Krisinformation');
  assert.equal(isNational(items[0]), false);
  assert.equal(isNational(items[1]), true);
});

test('ServiceAlerts: effekt först i rubriken, och "vissa turer" när bara turer nämns', () => {
  assert.equal(effectLabel(4), 'Omledd');
  assert.equal(effectLabel(7), '');
  assert.equal(onlySomeTrips({ trips: ['t1'], routes: [] }), true);
  assert.equal(onlySomeTrips({ trips: ['t1'], routes: ['r1'] }), false);
  const [item] = alertItems(
    [{ id: 'x', header: 'Linje 5 kör annan väg', description: '', periods: [{ start: NOW - 1000 }], routes: [], trips: ['t1'], stops: [], effect: 4, severity: 0 }],
    'skane',
    'Skånetrafiken',
    'Skåne',
    NOW
  );
  assert.equal(item.title, 'Omledd: Linje 5 kör annan väg (vissa turer)');
  assert.equal(item.effect, 'Omledd');
  assert.equal(item.someTrips, true);
});

test('Digitraffic: orsaken till förseningen, ur senaste raden fram till stationen', () => {
  const names = causeNameMap(
    [
      { categoryCode: 'K', categoryName: 'Kalusto', validFrom: '2017-01-01' },
      { categoryCode: 'O', categoryName: 'Gammal', validTo: '2020-01-01' },
    ],
    '2026-12-09T12:00:00Z'
  );
  assert.deepEqual(names, { K: 'Kalusto' });
  const rows = [{ causes: [{ categoryCode: 'K' }] }, { causes: [] }, { causes: [{ categoryCode: 'X' }] }];
  assert.equal(delayCause(rows, 1, names), 'Orsak enligt VR: Kalusto');
  assert.equal(delayCause(rows, 1, {}), '');
});

// Minsta möjliga protobuf-kodare för testet.
const varint = (n) => {
  const out = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
};
const bytesOf = (field, payload) => [...varint(field * 8 + 2), ...varint(payload.length), ...payload];
const num = (field, n) => [...varint(field * 8), ...varint(n)];
const str = (field, s) => bytesOf(field, [...new TextEncoder().encode(s)]);

test('TripUpdates: överhoppade hållplatser per tur, och matchning på hållplatsområde', () => {
  const stu = (stop, rel) => bytesOf(2, [...num(1, 3), ...str(4, stop), ...num(5, rel)]);
  const tu = (trip, ...updates) => bytesOf(2, bytesOf(3, [...bytesOf(1, str(1, trip)), ...updates.flat()]));
  const feed = new Uint8Array([...tu('t1', stu('9022012080001001', 1), stu('9022012080002001', 0)), ...tu('t2', stu('9022012080003001', 0))]);
  const skips = skippedStops(feed);
  assert.deepEqual(skips, { t1: ['9022012080001001'] });
  assert.equal(sameStopArea('9022012080001001', '9022012080001002'), true);
  assert.equal(sameStopArea('9022012080001001', '9022012080002001'), false);
  assert.equal(skipsThisStop({ tripId: 't1', _stopPointId: '9022012080001002' }, skips), true);
  assert.equal(skipsThisStop({ tripId: 't1', _stopPointId: '' }, skips), false);
  assert.equal(skipsThisStop({ tripId: 't2', _stopPointId: '9022012080003001' }, skips), false);
});

test('fel mellan källor: SL åt andra hållet, tvetydig station, nummerbyte, Öresundståg', () => {
  assert.equal(sameDirection('hässelby strand', 'Hässelby strand'), true);
  assert.equal(sameDirection('hagsätra', 'Hässelby strand'), false);
  assert.equal(sameDirection('', 'Hässelby strand'), true);

  const stations = [
    { name: 'Lund C', signature: 'Lu' },
    { name: 'Lunds central', shortName: 'Lund C', signature: 'Lux' },
  ];
  assert.equal(findLocationSignature(stations, 'Lund C'), 'Lu');
  assert.equal(findLocationSignature([{ name: 'Ån', shortName: 'X', signature: 'A1' }, { name: 'Y', shortName: 'Ån', signature: 'A2' }, { name: 'Ån', signature: 'A3' }], 'Ån'), '');

  const rows = [{ transportMode: 'train', _scheduledLocal: '2026-12-09T12:10', destination: 'Göteborg C' }];
  const extra = [
    { transportMode: 'train', _scheduledLocal: '2026-12-09T12:10', destination: 'Göteborg central' },
    { transportMode: 'train', _scheduledLocal: '2026-12-09T12:20', destination: 'Göteborg' },
  ];
  assert.equal(dropRenumbered(extra, rows).length, 1);

  const ore = (stop, rt) => ({ id: stop, transportMode: 'commuter', trainNumber: '1047', _scheduledLocal: '2026-12-09T12:10', hasRealtime: rt, line: 'Öresundståg 1047', track: '' });
  assert.equal(mergeSameTrains([ore('a', true), ore('b', false)]).length, 1);
  const pendel = (id) => ({ id, transportMode: 'commuter', trainNumber: '43', _scheduledLocal: '2026-12-09T12:10' });
  assert.equal(mergeSameTrains([pendel('a'), pendel('b')]).length, 2);
});

test('övervakning: 200 med fel, timhinkar, Retry-After, tidsbudget', async () => {
  assert.equal(badBody('application/json', ''), '200 tomt');
  assert.equal(badBody('application/json; charset=utf-8', '<html>'), '200 inte json');
  assert.equal(badBody('application/json', '{"error":"x"}'), '200 med fel');
  assert.equal(badBody('application/json', '{"RESPONSE":{"RESULT":[{"ERROR":{"MESSAGE":"x"}}]}}'), '200 med fel');
  assert.equal(badBody('application/json', '{"departures":[]}'), '');
  assert.equal(badBody('application/x-protobuf', ''), '');

  const hours = [
    { hour: '2026-12-09T12', source: 'sl', calls: 20, failures: 15 },
    { hour: '2026-12-09T11', source: 'sl', calls: 30, failures: 20 },
    { hour: '2026-12-09T12', source: 'trafikverket', calls: 40, failures: 2 },
    { hour: '2026-12-09T11', source: 'smhi', calls: 12, failures: 12 },
  ];
  const problems = evaluateHours(hours, '2026-12-09T12');
  assert.equal(problems.length, 2);
  assert.match(problems[0], /sl: över hälften.*två timmar i rad/);
  assert.match(problems[1], /smhi: 12 av 12 anrop förra timmen/);

  assert.equal(retryAfterSeconds('120'), 120);
  assert.equal(retryAfterSeconds('5'), 30);
  assert.equal(retryAfterSeconds(''), 60);
  assert.equal(retryAfterSeconds(new Date(NOW + 300000).toUTCString(), NOW), 300);

  let late = 0;
  const slow = new Promise((r) => setTimeout(() => r('sent'), 200));
  assert.equal(await withBudget(slow, 20, 'reserv', () => late++), 'reserv');
  assert.equal(await withBudget(Promise.resolve('snabb'), 20, 'reserv', () => late++), 'snabb');
  assert.equal(await withBudget(Promise.reject(new Error('x')), 20, 'reserv', () => late++), 'reserv');
  assert.equal(late, 2);
});
