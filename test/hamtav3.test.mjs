import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIRPORT_PICKUP, exitMinutes, flightPickupLink, readFlightLink } from '../lib/pickupSpots.mjs';
import { directionsLink, durationText, stationByName } from '../lib/carInstead.mjs';
import { ferryRouteLines, nearestTo, parseCameras, parseWeather, routeForHarbor, wktAnyLine } from '../lib/ferryRoad.mjs';
import { pickupMeta } from '../lib/pickupMeta.mjs';

test('flyglänken till Hämta går fram och tillbaka', () => {
  const link = flightPickupLink({ flightId: 'LH 2417', airport: 'ARN', scheduledAt: '2026-11-29T14:55:00' });
  assert.equal(link, 'https://alltiditid.se/hamta?flyg=LH2417&till=ARN&tid=2026-11-29T14%3A55');
  assert.deepEqual(readFlightLink(new URL(link).searchParams), { flightId: 'LH2417', airport: 'ARN', scheduledAt: '2026-11-29T14:55' });
  assert.equal(flightPickupLink({ flightId: 'SK1', airport: 'OSL', scheduledAt: '2026-11-29T14:55' }), null);
  assert.equal(readFlightLink(new URLSearchParams('flyg=<x>&till=ARN&tid=2026-11-29T14:55')), null);
  assert.ok(AIRPORT_PICKUP.GOT);
});

test('utrikes tar längre tid att komma ut än inrikes', () => {
  assert.equal(exitMinutes({ domestic: true }), 15);
  assert.equal(exitMinutes({ domestic: false }), 25);
  assert.equal(exitMinutes(null), 25);
});

test('förhandstexten för en flyglänk har flygplatsen men inget klockslag', () => {
  const meta = pickupMeta(new URL('https://alltiditid.se/hamta?flyg=LH2417&till=ARN&tid=2026-11-29T14:55'));
  assert.equal(meta.title, 'Hämta vid Arlanda | alltid i tid');
  assert.match(meta.ogTitle, /LH2417 live/);
  assert.ok(!/14:55/.test(JSON.stringify(meta)));
});

test('bil i stället: målet hittas på namnet, största stationen vinner', () => {
  const list = [
    { name: 'Malmö C', lat: 55.609, lon: 13.0, daily: 900 },
    { name: 'Malmö C', lat: 55.61, lon: 13.001, daily: 40 },
    { name: 'Lund C', lat: 55.705, lon: 13.186, daily: 700 },
  ];
  assert.deepEqual(stationByName(list, 'malmö c'), { lat: 55.609, lon: 13.0, name: 'Malmö C' });
  assert.equal(stationByName(list, 'Ystad'), null);
  assert.match(directionsLink({ lat: 55.70512345, lon: 13.1866 }, { lat: 55.609, lon: 13 }), /origin=55\.70512,13\.1866&destination=55\.609,13&travelmode=driving/);
  assert.equal(durationText(35), '35 min');
  assert.equal(durationText(100), '1 h 40 min');
  assert.equal(durationText(120), '2 h');
});

const LINE = 'LINESTRING (11.70 57.70, 11.72 57.71)';

test('färjeleden blir en linje med sina färjelägen', () => {
  assert.equal(wktAnyLine('MULTILINESTRING ((11 57, 11.1 57.1), (11.2 57.2, 11.3 57.3))').length, 4);
  const routes = ferryRouteLines([
    { Name: 'Hönöleden', Harbor: [{ Id: 1, Name: 'Hönö' }, { Id: 2, Name: 'Lilla Varholmen' }], Geometry: { WGS84: LINE } },
    { Name: 'Utan linje', Harbor: [{ Id: 3 }] },
  ]);
  assert.equal(routes.length, 1);
  assert.equal(routeForHarbor(routes, '2').name, 'Hönöleden');
  assert.equal(routeForHarbor(routes, '3'), null);
});

test('närmaste kamera och väderstation till leden, inom gränsen', () => {
  const cams = parseCameras([
    { Id: 'a', Name: 'Hönö färjeläge', Active: true, PhotoUrl: 'https://api.trafikinfo.trafikverket.se/v2/Images/a.jpg', PhotoTime: '2026-11-29T09:00:00+01:00', Geometry: { WGS84: 'POINT (11.701 57.701)' } },
    { Id: 'b', Name: 'Långt bort', Active: true, PhotoUrl: 'https://x/b.jpg', Geometry: { WGS84: 'POINT (18 59)' } },
    { Id: 'c', Name: 'Av', Active: false, PhotoUrl: 'https://x/c.jpg', Geometry: { WGS84: 'POINT (11.701 57.701)' } },
  ]);
  assert.equal(cams.length, 2);
  const line = wktAnyLine(LINE);
  assert.equal(nearestTo(line, cams, 2000).id, 'a');
  assert.equal(nearestTo(line, [cams[1]], 2000), null);

  const w = parseWeather([
    { Name: 'Nya', Geometry: { WGS84: 'POINT (11.75 57.72)' }, Observation: { Sample: '2026-11-29T09:00:00+01:00', Air: { Temperature: { Value: 1.4 } }, Surface: { Temperature: { Value: -0.6 } }, Wind: [{ Speed: { Value: 7.2 } }] } },
    { Name: 'Gamla', Geometry: { WGS84: 'POINT (11.8 57.75)' }, Measurement: { MeasureTime: '2026-11-29T09:00:00+01:00', Air: { Temp: 2 }, Road: { Temp: 1 }, Wind: { Force: 5 } } },
    { Name: 'Tom', Geometry: { WGS84: 'POINT (11.7 57.7)' }, Observation: {} },
  ]);
  assert.equal(w.length, 2);
  assert.deepEqual([w[0].air, w[0].road, w[0].wind], [1.4, -0.6, 7.2]);
  assert.deepEqual([w[1].air, w[1].road, w[1].wind], [2, 1, 5]);
  assert.equal(nearestTo(line, w, 25000).name, 'Nya');
});

import { onRequest } from '../functions/api/trafik.js';

test('action=ferryroad ger kamera, väder och störning vid färjeläget', async () => {
  const orig = globalThis.fetch;
  const end = new Date(Date.now() + 3600_000).toISOString();
  // Bilden ska vara färsk: äldre än 3 h visas inte (buggpanelen 28 dec 2026).
  const photo = new Date(Date.now() - 10 * 60_000);
  const photoClock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' }).format(photo);
  const reply = (type, list) => new Response(JSON.stringify({ RESPONSE: { RESULT: [{ [type]: list }] } }), { status: 200 });
  globalThis.fetch = async (url, init) => {
    const body = String(init && init.body);
    if (body.includes('"FerryRoute"')) return reply('FerryRoute', [{ Name: 'Hönöleden', Harbor: [{ Id: 7 }], Geometry: { WGS84: LINE } }]);
    if (body.includes('"Camera"')) return reply('Camera', [{ Id: 'a', Name: 'Hönö', Active: true, PhotoUrl: 'https://api.trafikinfo.trafikverket.se/v2/Images/a.jpg', PhotoTime: photo.toISOString(), Geometry: { WGS84: 'POINT (11.701 57.701)' } }]);
    if (body.includes('"WeatherMeasurepoint"')) return reply('WeatherMeasurepoint', [{ Name: 'Hönö', Geometry: { WGS84: 'POINT (11.71 57.70)' }, Observation: { Air: { Temperature: { Value: 3 } } } }]);
    if (body.includes('"Situation"')) return reply('Situation', [{ Deviation: [{ Id: 'f', MessageType: 'Färjor', SeverityCode: 4, EndTime: end, Header: 'Hönöleden: en färja i trafik', Geometry: { Point: { WGS84: 'POINT (11.71 57.705)' } } }] }]);
    return new Response('{}', { status: 404 });
  };
  try {
    const res = await onRequest({ request: new Request('https://alltiditid.se/api/trafik?action=ferryroad&harbor=fv:7'), env: { TRAFIKVERKET_API_KEY: 'tv' }, waitUntil() {} });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.camera.name, 'Hönö');
    assert.equal(body.camera.at, photoClock);
    assert.equal(body.weather.air, 3);
    assert.equal(body.events.length, 1);
    assert.equal(body.events[0].kind, 'ferry');
    const bad = await onRequest({ request: new Request('https://alltiditid.se/api/trafik?action=ferryroad&harbor=x'), env: {}, waitUntil() {} });
    assert.equal(bad.status, 400);
  } finally {
    globalThis.fetch = orig;
  }
});
