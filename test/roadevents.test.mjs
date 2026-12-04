import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  distanceToLine,
  eventsAlong,
  flowDelayAlong,
  parseSituations,
  parseTrafficFlow,
  projectOnLine,
  routeLine,
  thinLine,
  wktLine,
  wktPoint,
} from '../lib/roadEvents.mjs';

const NOW = Date.parse('2026-11-29T16:00:00+01:00');
// En rak väg Lund → Malmö, i små steg.
const ROUTE = Array.from({ length: 21 }, (_, i) => ({ lat: 55.7058 - (i * (55.7058 - 55.609)) / 20, lon: 13.1867 - (i * (13.1867 - 13.0007)) / 20 }));
const mid = ROUTE[10];

function dev(over) {
  return {
    Id: over.Id,
    MessageType: 'Olycka',
    SeverityCode: 4,
    StartTime: '2026-11-29T15:30:00+01:00',
    EndTime: '2026-11-29T18:00:00+01:00',
    RoadNumber: 'E22',
    LocationDescriptor: 'Mellan Lund och Malmö',
    Geometry: { Point: { WGS84: `POINT (${mid.lon} ${mid.lat})` } },
    ...over,
  };
}

test('WKT-punkter och linjer läses som lat/lon', () => {
  assert.deepEqual(wktPoint('POINT (18.0583 59.3301)'), { lat: 59.3301, lon: 18.0583 });
  assert.equal(wktPoint('nonsens'), null);
  assert.deepEqual(wktLine('LINESTRING (13 55, 13.1 55.1)'), [
    { lat: 55, lon: 13 },
    { lat: 55.1, lon: 13.1 },
  ]);
});

test('bara aktiva händelser, och små vägarbeten räknas inte', () => {
  const events = parseSituations(
    [
      {
        Deviation: [
          dev({ Id: 'a' }),
          dev({ Id: 'gammal', EndTime: '2026-11-29T15:00:00+01:00' }),
          dev({ Id: 'senare', StartTime: '2026-11-29T20:00:00+01:00' }),
          dev({ Id: 'litet', MessageType: 'Vägarbete', SeverityCode: 2 }),
          dev({ Id: 'stort', MessageType: 'Vägarbete', SeverityCode: 2, NumberOfLanesRestricted: 1 }),
          dev({ Id: 'tills-vidare', EndTime: '2026-11-29T15:00:00+01:00', ValidUntilFurtherNotice: true }),
          dev({ Id: 'farja', MessageType: 'Färjor' }),
          dev({ Id: 'a' }),
        ],
      },
    ],
    NOW
  );
  assert.deepEqual(
    events.map((e) => e.id),
    ['a', 'stort', 'tills-vidare', 'farja']
  );
  assert.equal(events[3].kind, 'ferry');
  assert.equal(events[0].kind, 'accident');
  assert.equal(events[1].lanes, 1);
});

test('avståndet till en linje i meter', () => {
  assert.ok(distanceToLine(mid, ROUTE) < 1);
  const off = { lat: mid.lat + 0.01, lon: mid.lon }; // cirka 1,1 km norrut
  const d = distanceToLine(off, ROUTE);
  assert.ok(d > 500 && d < 1200, String(d));
});

test('händelser längs rutten: nära med, långt bort inte, olycka före vägarbete, högst två', () => {
  const events = parseSituations(
    [
      {
        Deviation: [
          dev({ Id: 'arbete', MessageType: 'Vägarbete', SeverityCode: 5 }),
          dev({ Id: 'olycka', SeverityCode: 2 }),
          dev({ Id: 'hinder', MessageType: 'Hinder' }),
          dev({ Id: 'stockholm', Geometry: { Point: { WGS84: 'POINT (18.06 59.33)' } } }),
        ],
      },
    ],
    NOW
  );
  const along = eventsAlong(ROUTE, events);
  assert.deepEqual(
    along.map((e) => e.id),
    ['olycka', 'hinder']
  );
  assert.equal(along[0].line, undefined);
});

test('en händelse som är en linje räknas om någon del ligger på rutten', () => {
  const far = { lat: 56.2, lon: 13.6 };
  const events = parseSituations(
    [{ Deviation: [dev({ Id: 'linje', Geometry: { Point: { WGS84: `POINT (${far.lon} ${far.lat})` }, Line: { WGS84: `LINESTRING (${far.lon} ${far.lat}, ${mid.lon} ${mid.lat})` } } })] }],
    NOW
  );
  assert.equal(eventsAlong(ROUTE, events).length, 1);
});

const FLOW_TIME = new Date(NOW - 2 * 60_000).toISOString();
function lane(at, over = {}) {
  return {
    SiteId: over.SiteId ?? 1,
    MeasurementTime: FLOW_TIME,
    VehicleType: 'anyVehicle',
    VehicleFlowRate: 1200,
    AverageVehicleSpeed: 20,
    MeasurementSide: 'southWestBound',
    Geometry: { WGS84: `POINT (${at.lon} ${at.lat})` },
    ...over,
  };
}

test('detektorer: flödesviktad fart per plats och riktning, gamla mätningar och cyklar bort', () => {
  const sites = parseTrafficFlow(
    [
      lane(mid, { SiteId: 7, VehicleFlowRate: 600, AverageVehicleSpeed: 30 }),
      lane(mid, { SiteId: 7, VehicleFlowRate: 600, AverageVehicleSpeed: 70 }),
      lane(mid, { SiteId: 8, MeasurementSide: 'northEastBound' }),
      lane(ROUTE[3], { SiteId: 9, VehicleFlowRate: 0, AverageVehicleSpeed: 0 }),
      lane(ROUTE[4], { SiteId: 10, MeasurementTime: new Date(NOW - 60 * 60_000).toISOString() }),
      lane(ROUTE[5], { SiteId: 11, VehicleType: 'bicycle' }),
      { SiteId: 12, Geometry: { WGS84: 'inget' } },
    ],
    NOW
  );
  assert.equal(sites.length, 3);
  assert.equal(sites.find((s) => s.id === '7').kmh, 50);
  assert.equal(sites.find((s) => s.id === '9').kmh, null);
});

test('färdriktning och läge på rutten', () => {
  const pr = projectOnLine(mid, ROUTE);
  assert.ok(pr.dist < 1);
  assert.ok(pr.bearing > 200 && pr.bearing < 250, `bäring ${pr.bearing}`);
  assert.ok(pr.along > 7000 && pr.along < 9000);
});

test('kö: extra minuter ur detektorernas fart i rätt riktning, null utan detektor', () => {
  const sites = parseTrafficFlow(
    [
      lane(ROUTE[5], { SiteId: 1 }),
      lane(mid, { SiteId: 2 }),
      lane(ROUTE[15], { SiteId: 3 }),
      // Motsatt körbana: kö där påverkar inte oss.
      lane(ROUTE[12], { SiteId: 4, MeasurementSide: 'northEastBound', AverageVehicleSpeed: 5 }),
      // Fritt flöde räknas som mätt men ger ingen kö.
      lane(ROUTE[18], { SiteId: 5, AverageVehicleSpeed: 85 }),
      // Långt bort.
      lane({ lat: 59.3, lon: 18.0 }, { SiteId: 6 }),
    ],
    NOW
  );
  // Tre platser à 1 000 m i 20 km/h mot 80 km/h: 3 × 135 s ≈ 7 min.
  assert.deepEqual(flowDelayAlong(ROUTE, sites), { minutes: 7, segments: 4 });
  assert.equal(flowDelayAlong(ROUTE, sites.filter((s) => s.id === '6')), null);
  assert.deepEqual(flowDelayAlong(ROUTE, sites.filter((s) => s.id === '5')), { minutes: 0, segments: 1 });
});

test('detektorer tätt intill varandra delar på vägen', () => {
  const near = { lat: mid.lat - 0.0005, lon: mid.lon - 0.00096 };
  const sites = parseTrafficFlow([lane(mid, { SiteId: 1 }), lane(near, { SiteId: 2 })], NOW);
  const d = flowDelayAlong(ROUTE, sites);
  // Två detektorer nära varandra ger mindre än två hela kilometer kö.
  assert.equal(d.segments, 2);
  assert.ok(d.minutes <= 4);
});

test('Geoapifys geometri och utglesning', () => {
  const line = routeLine({ type: 'MultiLineString', coordinates: [[[13, 55], [13.1, 55.1]], [[13.2, 55.2]]] });
  assert.equal(line.length, 3);
  assert.deepEqual(line[2], { lat: 55.2, lon: 13.2 });
  const long = Array.from({ length: 1000 }, (_, i) => ({ lat: i, lon: i }));
  const thin = thinLine(long, 100);
  assert.equal(thin.length, 100);
  assert.deepEqual(thin[0], long[0]);
  assert.deepEqual(thin[99], long[999]);
});

import { onRequest } from '../functions/api/trafik.js';

test('action=drive lägger till kö och händelser från Trafikverket', async () => {
  const orig = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('geoapify')) {
      return new Response(
        JSON.stringify({ features: [{ properties: { time: 1080, distance: 15000 }, geometry: { type: 'LineString', coordinates: ROUTE.map((p) => [p.lon, p.lat]) } }] }),
        { status: 200 }
      );
    }
    const body = String(init && init.body);
    if (body.includes('TrafficFlow')) {
      const fresh = new Date(Date.now() - 60_000).toISOString();
      const rows = [ROUTE[5], mid, ROUTE[15]].map((at, i) => ({ ...lane(at, { SiteId: i }), MeasurementTime: fresh }));
      return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrafficFlow: rows }] } }), { status: 200 });
    }
    const end = new Date(Date.now() + 3600_000).toISOString();
    const start = new Date(Date.now() - 3600_000).toISOString();
    return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ Situation: [{ Deviation: [dev({ Id: 'olycka', StartTime: start, EndTime: end })] }] }] } }), { status: 200 });
  };
  try {
    const res = await onRequest({
      request: new Request('https://alltiditid.se/api/trafik?action=drive', {
        method: 'POST',
        body: JSON.stringify({ from: ROUTE[0], to: ROUTE[20] }),
      }),
      env: { GEOAPIFY_KEY: 'k', TRAFIKVERKET_API_KEY: 'tv' },
      waitUntil() {},
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.minutes, 18);
    assert.equal(body.delayMin, 7);
    assert.equal(body.traffic, true);
    assert.equal(body.events.length, 1);
    assert.equal(body.events[0].kind, 'accident');
    assert.match(body.checkedAt, /^\d{2}:\d{2}$/);
    // Positionen går bara till Geoapify, inte till Trafikverket.
    assert.ok(calls.filter((u) => u.includes('trafikverket')).length >= 2);
  } finally {
    globalThis.fetch = orig;
  }
});

test('action=drive utan Trafikverket-svar ger körtid utan trafik', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('geoapify')) {
      return new Response(JSON.stringify({ features: [{ properties: { time: 600, distance: 9000 }, geometry: { type: 'LineString', coordinates: ROUTE.map((p) => [p.lon, p.lat]) } }] }), { status: 200 });
    }
    return new Response('fel', { status: 500 });
  };
  try {
    const res = await onRequest({
      request: new Request('https://alltiditid.se/api/trafik?action=drive', { method: 'POST', body: JSON.stringify({ from: ROUTE[0], to: ROUTE[20] }) }),
      env: { GEOAPIFY_KEY: 'k', TRAFIKVERKET_API_KEY: 'tv' },
      waitUntil() {},
    });
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.minutes, 10);
    assert.equal(body.traffic, false);
    assert.equal(body.delayMin, null);
    assert.deepEqual(body.events, []);
  } finally {
    globalThis.fetch = orig;
  }
});
