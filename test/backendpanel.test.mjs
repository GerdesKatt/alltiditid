// Backendpanelen 9 dec 2026: fält vi missade i API:erna.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board, localAt, minuteNow } from './helpers.mjs';
import { waitTimes } from '../lib/flights.mjs';
import { trainJourney, missingTrains } from '../lib/trains.mjs';
import { smhiUrls } from '../lib/rain.mjs';

const now = minuteNow();
const t = (m) => localAt(now, m);
const call = (id, m, extra = {}) => ({
  scheduled: t(m), realtime: t(m), delay: 0, canceled: false, is_realtime: true,
  route: { name: 'Buss', designation: id, transport_mode: 'BUS', direction: 'Mål ' + id },
  trip: { trip_id: id }, agency: { name: 'Hallandstrafiken', operator: 'Nobina' },
  stop: { lat: 56.67, lon: 12.86 }, alerts: [], ...extra,
});

test('läge ändrat redan i Trafiklabs svar: previousTrack från tidtabellen', async () => {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('realtime-api.trafiklab.se/v1/departures/')) {
      return new Response(JSON.stringify({ stops: [{ id: '740000001', name: 'Halmstad busstation' }], departures: [
        call('10', 5, { scheduled_platform: { designation: 'A' }, realtime_platform: { designation: 'C' } }),
        call('11', 6, { scheduled_platform: { designation: 'B' }, realtime_platform: { designation: 'B' } }),
        call('12', 7, { scheduled_platform: { designation: 'D' } }),
      ] }));
    }
    return new Response('{}', { status: 404 });
  };
  const { body } = await board('action=departures&stopId=740000001&stopName=Halmstad%20busstation&mode=all&direction=departures', { TRAFIKLAB_REALTIME_API_KEY: 'rt' });
  const byLine = (l) => body.departures.find((d) => d.line.endsWith(` ${l}`));
  assert.ok(byLine('10').previousTrack, 'bytt läge märks');
  assert.notEqual(byLine('10').previousTrack, byLine('10').track);
  assert.equal(byLine('11').previousTrack, undefined, 'samma läge: inget byte');
  assert.equal(byLine('12').previousTrack, undefined, 'bara tidtabell: inget byte');
});

test('Swedavia Overflow: kön går förbi sensorerna', () => {
  const q = waitTimes([
    { QueueName: 'Security T5', Terminal: 'T5', CurrentProjectedWaitTime: 12, IsFastTrack: false, Overflow: true },
    { QueueName: 'Security T2', Terminal: 'T2', CurrentProjectedWaitTime: 4, IsFastTrack: false, Overflow: false },
  ]);
  assert.equal(q.find((x) => x.terminal === '5').overflow, true);
  assert.equal(q.find((x) => x.terminal === '2').overflow, undefined);
});

test('Trafikverket Deleted: borttagna annonseringar är inga tåg', () => {
  const ann = (sig, m, extra = {}) => ({
    AdvertisedTrainIdent: '535', AdvertisedTimeAtLocation: new Date(now.getTime() + m * 60000).toISOString(),
    ActivityType: 'Avgang', LocationSignature: sig, Advertised: true, ...extra,
  });
  const j = trainJourney([ann('Cst', 10), ann('Sod', 30, { Deleted: true }), ann('U', 50)], (s) => s, t(0));
  assert.ok(!j.stops.some((st) => st.signature === 'Sod'));
  const miss = missingTrains({
    announcements: [ann('Cst', 90, { Deleted: true })], known: [], direction: 'departures', nowLocal: t(0), nameOf: (s) => s, tvStation: 'Cst',
  });
  assert.equal(miss.length, 0);
});

test('SMHI: bara SNOW1g, PMP3g är avstängt', () => {
  const urls = smhiUrls(59.33, 18.06);
  assert.equal(urls.length, 1);
  assert.match(urls[0], /snow1g/);
});

test('ResRobot: varje sorts anrop har eget tak', async () => {
  const { resrobotPart, RESROBOT_CALLS_PER_DAY } = await import('../functions/api/trafik.js');
  assert.equal(resrobotPart('https://api.resrobot.se/v2.1/location.nearbystops?x'), 'resrobot-nara');
  assert.equal(resrobotPart('https://api.resrobot.se/v2.1/location.name?input=a'), 'resrobot-sok');
  assert.equal(resrobotPart('https://api.resrobot.se/v2.1/departureBoard?id=1'), 'resrobot-tavla');
  assert.equal(resrobotPart('https://api.resrobot.se/v2.1/trip?originId=1'), '');
  // 200 000 per 30 dagar.
  assert.ok(RESROBOT_CALLS_PER_DAY * 30 <= 200000);
});

test('ResRobot: dygnstaket nått ger 429 utan anrop', async () => {
  const { onRequest } = await import('../functions/api/trafik.js');
  const calls = [];
  globalThis.fetch = async (u) => {
    calls.push(String(u));
    return new Response('{}', { status: 404 });
  };
  // D1 som säger att dagens anrop redan är slut.
  const db = { prepare: () => ({ run: async () => ({}), bind: () => ({ first: async () => ({ n: 999999 }) }) }) };
  await onRequest({
    request: new Request('https://alltiditid.se/api/trafik?action=search&q=Halmstad'),
    env: { TRAFIKLAB_RESROBOT_KEY: 'rr', HISTORY: db },
    waitUntil() {},
  });
  assert.ok(!calls.some((c) => c.includes('api.resrobot.se')), 'inget anrop till ResRobot');
});

test('Swedavia: reservnyckel bara om den finns och skiljer sig', async () => {
  const { swedaviaBackupKey } = await import('../functions/api/trafik.js');
  assert.equal(swedaviaBackupKey('/flightinfo/v2/ARN/departures/2026-12-09', { SWEDAVIA_FLIGHTINFO_KEY_SECONDARY: 'b' }, 'a'), 'b');
  assert.equal(swedaviaBackupKey('/waittimepublic/v2/airports/ARN', { SWEDAVIA_WAITTIME_KEY_SECONDARY: 'w' }, 'a'), 'w');
  assert.equal(swedaviaBackupKey('/flightinfo/v2/ARN/departures/2026-12-09', {}, 'a'), '');
  assert.equal(swedaviaBackupKey('/flightinfo/v2/ARN/departures/2026-12-09', { SWEDAVIA_FLIGHTINFO_KEY_SECONDARY: 'a' }, 'a'), '');
});
