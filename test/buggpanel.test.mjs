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

// ---------------------------------------------------------------------------
// Veckosvepet 14 dec 2026 (Avgångar + data).
// ---------------------------------------------------------------------------
import { latestOfSameRide, laterFrom } from '../lib/plan.mjs';
import { evaluateHours } from '../lib/health.mjs';
import { board, localAt, minuteNow } from './helpers.mjs';

test('Fler resor: en resa med inställt tåg till samma buss tar inte platsen från en som går', () => {
  const P = (name, time) => ({ name, time, date: '2026-12-14' });
  const ride = (line, from, to, cancelled = false) => ({ kind: 'ride', mode: 'train', line, from, to, minutes: 30, cancelled });
  const bus = () => ({ kind: 'ride', mode: 'bus', line: 'Regionbuss 511', from: P('Hässleholm C', '10:40'), to: P('Örkelljunga', '11:15'), minutes: 35 });
  const ok = { dep: '09:30', depDate: '2026-12-14', changes: 1, legs: [ride('Pågatåg 1208', P('Lund C', '09:30'), P('Hässleholm C', '10:05')), bus()] };
  const off = { dep: '10:00', depDate: '2026-12-14', changes: 1, legs: [ride('Öresundståg 1030', P('Lund C', '10:00'), P('Hässleholm C', '10:33'), true), bus()] };
  assert.deepEqual(latestOfSameRide([ok, off]).map((t) => t.dep), ['09:30']);
});

test('Fler resor: nästa sida räknas från promenadens start, inte bussens', () => {
  const tr = { depDate: '2026-12-14', legs: [{ kind: 'walk', from: { time: '10:02', date: '2026-12-14' } }, { kind: 'ride', from: { time: '10:10', date: '2026-12-14' } }] };
  assert.deepEqual(laterFrom([tr]), { date: '2026-12-14', time: '10:03' });
});

test('hälsan: ett avbrott som fortsätter in i nästa timme larmar, fast få anrop hunnit göras', () => {
  const rows = [
    { hour: '2026-12-14T08', source: 'trafiklab', calls: 200, failures: 200 },
    { hour: '2026-12-14T09', source: 'trafiklab', calls: 4, failures: 4 },
  ];
  assert.equal(evaluateHours(rows, '2026-12-14T09').length, 1);
  // Går det igen i den nya timmen: inget larm.
  assert.equal(evaluateHours([rows[0], { ...rows[1], failures: 0 }], '2026-12-14T09').length, 0);
});

test('hälsan: D1 som inte svarar ger 503, inte ok', async () => {
  const fail = () => {
    throw new Error('D1_ERROR: overloaded');
  };
  const db = { prepare: () => ({ bind: () => ({ all: fail, run: fail, first: fail }), all: fail, run: fail, first: fail }) };
  const { onRequest } = await import('../functions/api/trafik.js');
  const res = await onRequest({ request: new Request('https://alltiditid.se/api/trafik?action=health'), env: { HISTORY: db }, waitUntil() {} });
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.ok, false);
});

test('tavlan: Trafiklab +10 och Trafikverket utan prognos är inte "Inväntar avgång" före den nya tiden', async () => {
  const now = minuteNow();
  const t = (m) => localAt(now, m, 0);
  const iso = (m) => new Date(now.getTime() + m * 60000).toISOString();
  const train = (num, sched, real) => ({
    scheduled: t(sched), realtime: t(real), delay: (real - sched) * 60, canceled: false, is_realtime: true,
    route: { name: 'Ø Kalmar - Lund', designation: '803', transport_mode: 'TRAIN', direction: 'Kalmar C' },
    trip: { trip_id: 'T' + num, technical_number: num }, agency: { name: 'Skånetrafiken' }, alerts: [],
  });
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('realtime-api.trafiklab.se/v1/')) {
      return new Response(JSON.stringify({ stops: [{ id: '1', name: 'Svepstation' }], departures: [train(431, -3, 7)], arrivals: [train(431, -3, 7)] }));
    }
    if (u.includes('trafikverket')) {
      if ((opts.body || '').includes('TrainStation')) return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainStation: [{ LocationSignature: 'Sv', AdvertisedLocationName: 'Svepstation' }] }] } }));
      // Ingen prognos och ingen faktisk tid: Trafikverket vet inget om förseningen.
      return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainAnnouncement: [{ AdvertisedTrainIdent: '431', AdvertisedTimeAtLocation: iso(-3) }] }] } }));
    }
    return new Response('{}', { status: 404 });
  };
  const env = { TRAFIKLAB_REALTIME_API_KEY: 'rt', TRAFIKVERKET_API_KEY: 'tv' };
  const dep = (await board('action=departures&stopId=740000998&stopName=Svepstation&mode=all&direction=departures', env)).body.departures.find((d) => d.trainNumber === '431');
  assert.ok(dep, 'tåget finns');
  assert.equal(dep.status, 'delayed');
  assert.ok(!dep.pending, 'den nya tiden har inte passerat');
  assert.doesNotMatch(dep.deviation || '', /Inväntar/);
});
