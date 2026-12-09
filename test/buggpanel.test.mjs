// Buggpanelen 9 dec 2026: fallen som panelen hittade och som rättades. Ett test per fynd.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingTrains } from '../lib/trains.mjs';
import { normalizeFlight } from '../lib/flights.mjs';
import { ferryDepartures } from '../lib/ferries.mjs';
import { parseTicket, atLive, at } from '../lib/ticket.mjs';
import { matchesQuery, weatherItems } from '../lib/disruptionsPage.mjs';
import { vrBoard } from '../lib/finland.mjs';
import { nextStep } from '../lib/tripStep.mjs';
import { withStartWalk, mapTrips } from '../lib/plan.mjs';

test('sent tåg som bara Trafikverket har är sent på tavlan, inte i tid', () => {
  const rows = missingTrains({
    announcements: [
      { AdvertisedTrainIdent: '537', LocationSignature: 'U', ActivityType: 'Avgang', Advertised: true, AdvertisedTimeAtLocation: '2026-12-09T11:28:00+01:00', EstimatedTimeAtLocation: '2026-12-09T11:53:00+01:00', ProductInformation: [{ Description: 'SJ Regional' }], ToLocation: [{ LocationName: 'Cst', Order: 0 }] },
    ],
    known: [],
    direction: 'departures',
    nowLocal: '2026-12-09T10:00',
    nameOf: (s) => s,
    tvStation: 'U',
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'delayed');
  assert.equal(rows[0].delayMinutes, 25);
});

const swedavia = (sched, statusSv) => ({
  FlightId: 'SK1',
  ArrivalAirportSwedish: 'London',
  AirlineOperator: { IATA: 'SK', ICAO: 'SAS', Name: 'SAS' },
  DepartureTime: { ScheduledUtc: sched, EstimatedUtc: null, ActualUtc: null },
  LocationAndStatus: { Terminal: '5', Gate: '', FlightLegStatus: 'SCH', FlightLegStatusSwedish: statusSv },
  RemarksSwedish: [],
  DIIndicator: 'I',
});

test('flyg: "Ny tid 01:10" för ett flyg 17:30 är nästa natt', () => {
  const f = normalizeFlight(swedavia('2026-12-09T16:30:00Z', 'Ny tid 01:10'), 'departures');
  assert.equal(f.expectedAt, '2026-12-10T01:10');
  assert.equal(f.status, 'delayed');
});

test('flyg: "Beräknad 20:20" för ett flyg 20:30 är tio minuter tidigt, inte ett dygn sent', () => {
  const f = normalizeFlight(swedavia('2026-12-09T19:30:00Z', 'Beräknad 20:20'), 'departures');
  assert.equal(f.expectedAt, '2026-12-09T20:20');
  assert.notEqual(f.status, 'delayed');
});

test('vägfärja: "Inställd tur" i texten gör turen inställd, "kan förekomma" gör det inte', () => {
  const toLocal = (iso) => iso.slice(0, 16);
  const ann = (id, info) => ({ Id: id, DepartureTime: '2026-12-09T14:30', Route: { Name: 'Ljusteröleden' }, ToHarbor: { Name: 'Ljusterö' }, Info: [info] });
  const [a, b] = ferryDepartures([ann(1, 'Inställd tur på grund av hårt väder'), ann(2, 'Inställda turer kan förekomma')], toLocal);
  assert.equal(a.status, 'cancelled');
  assert.equal(b.status, 'on-time');
});

test('biljett: "SJ 545" och "Tåg nr 545" är tåg, inte flyg', () => {
  assert.deepEqual(parseTicket('SJ 545'), { kind: 'train', number: '545' });
  assert.deepEqual(parseTicket('Tåg nr 545'), { kind: 'train', number: '545' });
  assert.deepEqual(parseTicket('SK 1415'), { kind: 'flight', number: 'SK1415' });
  assert.deepEqual(parseTicket('DY4321'), { kind: 'flight', number: 'DY4321' });
});

test('Störningar: linjenummer mot linjerna, ortnamn från början av ett ord', () => {
  const it = (o) => ({ title: '', text: '', from: 'SL', lines: [], stops: [], ...o });
  assert.equal(matchesQuery(it({ lines: ['Buss 40'], text: 'Från 4 december' }), 'Buss 4'), false);
  assert.equal(matchesQuery(it({ lines: ['Buss 4'] }), 'Buss 4'), true);
  assert.equal(matchesQuery(it({ stops: ['Medborgarplatsen'] }), 'Ed'), false);
  assert.equal(matchesQuery(it({ stops: ['T-Centralen'] }), 'centr'), true);
  assert.equal(matchesQuery(it({ lines: ['Tåg'], text: 'Signalfel i Hallsberg' }), 'Hallsberg'), true);
});

test('Störningar: en SMHI-varning som redan slutat visas inte som Nu', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const items = weatherItems([{ id: 'a', text: 'Halka', level: 2, start: now - 3600_000, end: now - 60_000 }, { id: 'b', text: 'Snö', level: 2, start: now - 3600_000, end: now + 3600_000 }], now);
  assert.deepEqual(items.map((i) => i.id), ['smhi:b']);
});

test('Helsingfors: ringbanan (I/P) syns på tavlan med flygplatsen som mål', () => {
  const r = (c, type, t) => ({ stationShortCode: c, type, scheduledTime: t, trainStopping: true, commercialStop: true });
  const trains = [{ trainNumber: 9001, departureDate: '2026-12-09', commuterLineID: 'I', trainCategory: 'Commuter', timeTableRows: [r('HKI', 'DEPARTURE', '2026-12-09T10:00:00.000Z'), r('LEN', 'ARRIVAL', '2026-12-09T10:30:00.000Z'), r('LEN', 'DEPARTURE', '2026-12-09T10:31:00.000Z'), r('HKI', 'ARRIVAL', '2026-12-09T11:00:00.000Z')] }];
  const rows = vrBoard(trains, 'HKI', 'departures', '2026-12-09T09:50', (iso) => iso.slice(0, 16), {});
  assert.equal(rows.length, 1);
  assert.match(rows[0].destination, /flygplats/);
});

test('över midnatt: buss 23:50 som går 00:20 räknas nästa dygn', () => {
  const P = (name, time, rtTime, date) => ({ name, time, rtTime, track: '', date });
  const trip = { dep: '00:20', arr: '00:40', depDate: '2026-12-10', arrDate: '2026-12-10', minutes: 20, changes: 0, legs: [{ kind: 'ride', mode: 'bus', line: 'Buss 1', direction: 'X', from: P('A', '23:50', '00:20', '2026-12-09'), to: P('B', '00:10', '00:40', '2026-12-09'), minutes: 20, cancelled: false }] };
  const step = nextStep(trip, at('2026-12-09', '23:55'), {});
  assert.equal(step.kind, 'before');
  assert.equal(step.departsIn, 25);
  assert.equal(atLive('2026-12-09', '23:50', '00:20') - at('2026-12-09', '23:50'), 30 * 60_000);
  assert.equal(atLive('2026-12-10', '00:05', '23:58') - at('2026-12-10', '00:05'), -7 * 60_000);
});

test('över midnatt: promenaden till en buss 00:03 börjar dagen före, och ResRobots rtDate gäller', () => {
  const P = (name, time, rtTime, date) => ({ name, time, rtTime, track: '', date });
  const [w] = withStartWalk([{ dep: '00:03', arr: '00:20', depDate: '2026-12-10', legs: [{ kind: 'ride', from: P('S', '00:03', '', '2026-12-10'), to: P('T', '00:20', '', '2026-12-10') }] }], { from: { name: 'Hem' }, stopName: 'S', meters: 500, minutes: 7 });
  assert.equal(w.dep, '23:56');
  assert.equal(w.depDate, '2026-12-09');
  const leg = (time, rtTime, rtDate) => ({ name: 'A', time, rtTime, date: '2026-12-09', rtDate });
  const [trip] = mapTrips({ Trip: [{ duration: 'PT20M', LegList: { Leg: [{ type: 'JNY', name: 'Buss 1', Origin: leg('23:50:00', '00:20:00', '2026-12-10'), Destination: leg('23:59:00', '00:29:00', '2026-12-10'), Product: [{ catOutL: 'Buss', displayNumber: '1' }] }] } }] });
  assert.equal(trip.dep, '00:20');
  assert.equal(trip.depDate, '2026-12-10');
});

test('nattåg: efter midnatt följs gårdagens tåg som rullar, inte kvällens med samma nummer', async () => {
  const { onRequest } = await import('../functions/api/trafik.js');
  const NOW = Date.parse('2026-12-09T23:20:00Z'); // 00:20 svensk tid den 10/12
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...a) {
      if (a.length === 0) super(NOW);
      else super(...a);
    }
    static now() {
      return NOW;
    }
  };
  const realFetch = globalThis.fetch;
  const ann = (sig, act, time, actual) => ({ AdvertisedTrainIdent: '94', LocationSignature: sig, ActivityType: act, Advertised: true, AdvertisedTimeAtLocation: `${time}+01:00`, ...(actual ? { TimeAtLocation: `${actual}+01:00` } : {}), ProductInformation: [{ Description: 'SJ Nattåg' }] });
  globalThis.fetch = async (url, init) => {
    const body = String((init && init.body) || '');
    if (body.includes('TrainStation')) return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainStation: [{ LocationSignature: 'Cst', AdvertisedLocationName: 'Stockholm C' }, { LocationSignature: 'Lå', AdvertisedLocationName: 'Luleå C' }] }] } }));
    const d = /ScheduledDepartureDateTime" value="([\d-]+)"/.exec(body)?.[1];
    const list = d === '2026-12-09' ? [ann('Cst', 'Avgang', '2026-12-09T22:00', '2026-12-09T22:01'), ann('Lå', 'Ankomst', '2026-12-10T10:00')] : d === '2026-12-10' ? [ann('Cst', 'Avgang', '2026-12-10T22:00'), ann('Lå', 'Ankomst', '2026-12-11T10:00')] : [];
    return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainAnnouncement: list }] } }));
  };
  try {
    for (const qs of ['action=train&number=94', 'action=train&number=94&date=2026-12-10']) {
      const res = await onRequest({ request: new Request(`https://alltiditid.se/api/trafik?${qs}`), env: { TRAFIKVERKET_API_KEY: 'x', TRAFIKLAB_REALTIME_API_KEY: 'y' }, waitUntil() {} });
      const j = await res.json();
      assert.equal(j.date, '2026-12-09', qs);
    }
  } finally {
    globalThis.Date = RealDate;
    globalThis.fetch = realFetch;
  }
});
