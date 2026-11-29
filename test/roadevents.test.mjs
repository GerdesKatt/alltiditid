import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  delayAlong,
  distanceToLine,
  eventsAlong,
  parseSituations,
  parseTravelTimes,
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

test('kö: extra minuter på mätta sträckor som rutten följer, null utan mätning', () => {
  const segs = parseTravelTimes([
    { Id: '1', Name: 'Lund–Malmö', TravelTime: 900, FreeFlowTravelTime: 600, Geometry: { WGS84: `LINESTRING (${ROUTE[2].lon} ${ROUTE[2].lat}, ${mid.lon} ${mid.lat}, ${ROUTE[18].lon} ${ROUTE[18].lat})` } },
    { Id: '2', TravelTime: 900, FreeFlowTravelTime: 600, Geometry: { WGS84: 'LINESTRING (18.0 59.3, 18.1 59.4)' } },
    { Id: '3', TravelTime: 'x', FreeFlowTravelTime: 600, Geometry: { WGS84: 'LINESTRING (13 55, 13.1 55.1)' } },
    { Id: '4', Deleted: true, TravelTime: 900, FreeFlowTravelTime: 600, Geometry: { WGS84: 'LINESTRING (13 55, 13.1 55.1)' } },
  ]);
  assert.equal(segs.length, 2);
  assert.deepEqual(delayAlong(ROUTE, segs), { minutes: 5, segments: 1 });
  assert.equal(delayAlong(ROUTE, [segs[1]]), null);
});

test('restider i minuter känns igen på farten', () => {
  const [seg] = parseTravelTimes([{ Id: 'm', TravelTime: 12, FreeFlowTravelTime: 10, Length: 12000, Geometry: { WGS84: 'LINESTRING (13 55, 13.1 55.1)' } }]);
  assert.equal(seg.extraSec, 120);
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
    if (body.includes('TravelTimeRoute')) {
      return new Response(
        JSON.stringify({
          RESPONSE: {
            RESULT: [
              { TravelTimeRoute: [{ Id: '1', TravelTime: 900, FreeFlowTravelTime: 600, Geometry: { WGS84: `LINESTRING (${ROUTE[2].lon} ${ROUTE[2].lat}, ${mid.lon} ${mid.lat}, ${ROUTE[18].lon} ${ROUTE[18].lat})` } }] },
            ],
          },
        }),
        { status: 200 }
      );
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
    assert.equal(body.delayMin, 5);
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
