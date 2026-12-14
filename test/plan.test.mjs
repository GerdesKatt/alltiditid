// Reseplaneraren: vad som helst man skriver, från där man står.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/trafik.js';
import { agencyName, isCoordName, isoMinutes, mapTrips, nameEnds, pickDestination } from '../lib/plan.mjs';

const leg = (type, from, dep, to, arr, product, extra = {}) => ({
  type,
  Origin: { name: from, time: `${dep}:00`, date: '2026-11-26' },
  Destination: { name: to, time: `${arr}:00`, date: '2026-11-26' },
  ...(product ? { Product: [product] } : {}),
  ...extra,
});
const karlstadTrip = {
  duration: 'PT3H40M',
  LegList: {
    Leg: [
      leg('WALK', 'Herrängens gård', '17:02', 'Herrängens gård', '17:06', null, { duration: 'PT4M', dist: 290 }),
      leg('JNY', 'Herrängens gård', '17:06', 'Fruängen', '17:14', { catCode: 7, catOutL: 'Buss', displayNumber: '144', operator: 'SL' }, { direction: 'Fruängen', duration: 'PT8M' }),
      leg('TRSF', 'Fruängen', '17:14', 'Fruängen', '17:14', null, { duration: 'PT0M' }),
      leg('JNY', 'Fruängen', '17:16', 'T-Centralen', '17:33', { catCode: 5, catOutL: 'Tunnelbana', displayNumber: '14', operator: 'SL' }, { direction: 'Mörby centrum', duration: 'PT17M' }),
      leg('WALK', 'T-Centralen', '17:33', 'Stockholm Centralstation', '17:40', null, { duration: 'PT7M', dist: 350 }),
      leg('JNY', 'Stockholm Centralstation', '17:52', 'Karlstad Centralstation', '20:42', { catCode: 2, catOutL: 'Regionaltåg', displayNumber: '65', operator: 'SJ' }, { direction: 'Karlstad C', duration: 'PT2H50M' }),
    ],
  },
};

test('isoMinutes läser ISO-tider', () => {
  assert.equal(isoMinutes('PT1H25M'), 85);
  assert.equal(isoMinutes('PT7M'), 7);
  assert.equal(isoMinutes(''), 0);
});

test('pickDestination: hållplats eller adress', () => {
  assert.deepEqual(pickDestination({ stopLocationOrCoordLocation: [{ StopLocation: { extId: '740000006', name: 'Karlstad Centralstation' } }] }), {
    kind: 'stop', id: '740000006', name: 'Karlstad Centralstation',
  });
  const a = pickDestination({ stopLocationOrCoordLocation: [{ CoordLocation: { name: 'Drottninggatan 1, Stockholm', lat: 59.33, lon: 18.06 } }] });
  assert.equal(a.kind, 'coord');
  assert.equal(pickDestination({}), null);
});

test('mapTrips: gång, buss, T-bana, gång och regionaltåg; tomma byten försvinner', () => {
  const [trip] = mapTrips({ Trip: [karlstadTrip] });
  assert.equal(trip.dep, '17:02');
  assert.equal(trip.arr, '20:42');
  assert.equal(trip.minutes, 220);
  assert.equal(trip.changes, 2);
  assert.deepEqual(trip.legs.map((l) => (l.kind === 'walk' ? `gå ${l.minutes}` : `${l.mode} ${l.line}`)), [
    'gå 4', 'bus Buss 144', 'subway Tunnelbana 14', 'gå 7', 'train Regionaltåg 65',
  ]);
});

test('action=plan: från en position, till vad man skrev', async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    urls.push(u);
    if (u.includes('/location.name?input=Karlstad')) {
      return new Response(JSON.stringify({ stopLocationOrCoordLocation: [{ StopLocation: { extId: '740000006', name: 'Karlstad Centralstation' } }] }));
    }
    if (u.includes('/trip?')) return new Response(JSON.stringify({ Trip: [karlstadTrip] }));
    return new Response('{}', { status: 404 });
  };
  const res = await onRequest({
    request: new Request('https://alltiditid.se/api/trafik?action=plan', {
      method: 'POST',
      body: JSON.stringify({ to: 'Karlstad', lat: 59.2801, lon: 17.9612 }),
    }),
    env: { TRAFIKLAB_RESROBOT_KEY: 'rr' },
    waitUntil() {},
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.fromHere, true);
  assert.equal(body.trips[0].legs.length, 5);
  const trip = urls.find((u) => u.includes('/trip?'));
  assert.ok(trip.includes('originCoordLat=59.28010') && trip.includes('destId=740000006'));
  assert.ok(!urls.some((u) => u.includes('59.2801') && u.includes('alltiditid.se')), 'positionen syns inte i vår adress');
});

test('action=plan kräver POST och en start', async () => {
  const get = await onRequest({ request: new Request('https://alltiditid.se/api/trafik?action=plan'), env: { TRAFIKLAB_RESROBOT_KEY: 'rr' }, waitUntil() {} });
  assert.equal(get.status, 405);
  const none = await onRequest({
    request: new Request('https://alltiditid.se/api/trafik?action=plan', { method: 'POST', body: JSON.stringify({ to: 'Karlstad' }) }),
    env: { TRAFIKLAB_RESROBOT_KEY: 'rr' },
    waitUntil() {},
  });
  assert.equal(none.status, 400);
});

test('action=plan: datum, tid och framme senast går vidare till ResRobot', async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    urls.push(u);
    if (u.includes('/location.name?')) {
      return new Response(JSON.stringify({ stopLocationOrCoordLocation: [{ StopLocation: { extId: '740000006', name: 'Karlstad Centralstation' } }] }));
    }
    if (u.includes('/trip?')) return new Response(JSON.stringify({ Trip: [karlstadTrip] }));
    return new Response('{}', { status: 404 });
  };
  const res = await onRequest({
    request: new Request('https://alltiditid.se/api/trafik?action=plan', {
      method: 'POST',
      body: JSON.stringify({ to: 'Karlstad', fromId: '740021705', date: '2026-11-27', time: '09:00', arrive: true }),
    }),
    env: { TRAFIKLAB_RESROBOT_KEY: 'rr' },
    waitUntil() {},
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.arrive, true);
  assert.equal(body.trips[0].arrDate, '2026-11-26');
  const trip = urls.find((u) => u.includes('/trip?'));
  assert.ok(trip.includes('date=2026-11-27') && trip.includes('time=09:00') && trip.includes('searchForArrival=1'));
});

test('action=plan: en gatuadress söks bland adresser först och planeras till koordinaterna', async () => {
  const urls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    urls.push(u);
    if (u.includes('/location.name?') && u.includes('type=A')) {
      return new Response(JSON.stringify({ stopLocationOrCoordLocation: [{ CoordLocation: { name: 'Drottninggatan 12, Karlstad', lat: 59.3805, lon: 13.5034 } }] }));
    }
    if (u.includes('/trip?')) return new Response(JSON.stringify({ Trip: [karlstadTrip] }));
    return new Response('{}', { status: 404 });
  };
  const res = await onRequest({
    request: new Request('https://alltiditid.se/api/trafik?action=plan', {
      method: 'POST',
      body: JSON.stringify({ to: 'Drottninggatan 12 Karlstad', lat: 59.2801, lon: 17.9612 }),
    }),
    env: { TRAFIKLAB_RESROBOT_KEY: 'rr' },
    waitUntil() {},
  });
  assert.equal(res.status, 200);
  const trip = urls.find((u) => u.includes('/trip?'));
  assert.ok(trip.includes('destCoordLat=59.3805') && trip.includes('originCoordLat='), 'från position till adress');
  assert.ok(urls.findIndex((u) => u.includes('type=A')) < urls.findIndex((u) => u.includes('/trip?')));
});

test('namn: SL i stället för Länstrafik, pendeltåg, regionaltåg och expressbuss utan dubbelord', () => {
  const ride = (product) => ({ type: 'JNY', Origin: { name: 'A', time: '08:00' }, Destination: { name: 'B', time: '08:10' }, Product: [product], duration: 'PT10M' });
  const [trip] = mapTrips({
    Trip: [{ duration: 'PT1H', LegList: { Leg: [
      ride({ catCode: '7', catOutL: 'Länstrafik - Buss', displayNumber: '144', operator: 'SL' }),
      ride({ catCode: '4', catOutL: 'Länstrafik - Tåg', displayNumber: '43', operator: 'SL' }),
      ride({ catCode: '2', catOutL: 'Regional Tåg', displayNumber: '167', operator: 'SJ' }),
      ride({ catCode: '3', catOutL: 'Expressbuss', displayNumber: 'Buss 814', operator: 'Värmlandstrafik' }),
      ride({ catCode: '7', catOutL: 'Länstrafik - Buss', displayNumber: '1', operatorInfo: { name: 'Västtrafik' } }),
      ride({ catCode: '3', catOutL: 'Expressbuss Buss', displayNumber: '814' }),
    ] } }],
  });
  assert.deepEqual(trip.legs.map((l) => `${l.agency} ${l.line}`), [
    'SL Buss 144', 'SL Pendeltåg 43', 'SJ Regionaltåg 167', 'Värmlandstrafik Expressbuss 814', 'Västtrafik Buss 1', ' Expressbuss 814',
  ]);
  assert.equal(agencyName('Storstockholms Lokaltrafik'), 'SL');
});

test('byte (TRSF): bytestiden, inte en gångtid', () => {
  const [trip] = mapTrips({ Trip: [{ duration: 'PT1H', LegList: { Leg: [
    leg('JNY', 'Fruängen', '08:43', 'T-Centralen', '09:02', { catCode: 5, catOutL: 'Tunnelbana', displayNumber: '14' }, { duration: 'PT19M' }),
    leg('TRSF', 'T-Centralen', '09:02', 'Stockholm Centralstation', '09:22', null, { duration: 'PT20M', dist: 100 }),
    leg('JNY', 'Stockholm Centralstation', '09:22', 'Sundsvall Centralstation', '12:56', { catCode: 1, catOutL: 'Snabbtåg', displayNumber: '566' }, { duration: 'PT3H34M' }),
  ] } }] });
  const change = trip.legs[1];
  assert.equal(change.transfer, true);
  assert.equal(change.minutes, 20);
  assert.equal(trip.legs[0].kind, 'ride');
});

import { trafficForCounty } from '../lib/countyTraffic.mjs';
test('länets trafikbolag från länsnamn', () => {
  assert.equal(trafficForCounty('Dalarnas län')?.name, 'Dalatrafik');
  assert.equal(trafficForCounty('Västra Götalands län')?.name, 'Västtrafik');
  assert.equal(trafficForCounty('Västmanlands län')?.name, 'VL');
  assert.equal(trafficForCounty('Västernorrlands län')?.name, 'Din Tur');
  assert.equal(trafficForCounty('Stockholms län')?.name, 'SL');
  assert.equal(trafficForCounty('Örebro län')?.name, 'Länstrafiken Örebro');
  assert.equal(trafficForCounty(''), null);
});

test('mapTrips: väntan i gångsträckan visas som väntan, inte gångtid', () => {
  const [trip] = mapTrips({
    Trip: [
      {
        duration: 'PT40M',
        LegList: {
          Leg: [
            leg('JNY', 'Liseberg', '15:00', 'Korsvägen', '15:02', { catCode: 6, catOutL: 'Spårvagn', displayNumber: '5', operator: 'Västtrafik' }, { duration: 'PT2M' }),
            leg('WALK', 'Korsvägen', '15:02', 'Korsvägen läge B', '15:17', null, { duration: 'PT15M', dist: 112 }),
            leg('JNY', 'Korsvägen läge B', '15:17', 'Mölndal', '15:30', { catCode: 7, catOutL: 'Buss', displayNumber: '752', operator: 'Västtrafik' }, { duration: 'PT13M' }),
            leg('WALK', 'Mölndal', '15:30', 'Hem', '15:40', null, { duration: 'PT10M', dist: 100 }),
          ],
        },
      },
    ],
  });
  const walks = trip.legs.filter((l) => l.kind === 'walk');
  assert.equal(walks[0].minutes, 2);
  assert.equal(walks[0].wait, 13);
  // Sista sträckan: ingen avgång att vänta på.
  assert.equal(walks[1].wait, undefined);
});

test('sista promenaden till ett område får målets namn, inte koordinater', () => {
  const data = {
    Trip: [
      {
        duration: 'PT31M',
        LegList: {
          Leg: [
            leg('WALK', '59.272000, 17.920000', '12:52', 'Skärholmen T-bana', '13:06', null, { duration: 'PT14M', dist: 1164 }),
            leg('JNY', 'Skärholmen T-bana', '13:06', 'Liljeholmen T-bana', '13:18', { name: 'Länstrafik - Tunnelbana 13', catOutL: 'Tunnelbana', displayNumber: '13' }),
            leg('WALK', 'Liljeholmen T-bana', '13:18', '59.310049, 18.022752', '13:23', null, { duration: 'PT5M', dist: 392 }),
          ],
        },
      },
    ],
  };
  const trips = nameEnds(mapTrips(data), { from: '', to: 'Liljeholmen' });
  const legs = trips[0].legs;
  assert.equal(legs[2].to.name, 'Liljeholmen');
  assert.equal(legs[0].from.name, '');
  assert.equal(legs[0].to.name, 'Skärholmen T-bana');
  assert.ok(!JSON.stringify(trips).match(/\d+\.\d{4,}, \d+\.\d{4,}/));
  // Starttid + promenad = avgång: 12:52 + 14 min = 13:06.
  assert.equal(trips[0].dep, '12:52');
  assert.equal(legs[0].minutes, 14);
  assert.equal(legs[1].from.time, '13:06');
  assert.equal(trips[0].arr, '13:23');
  assert.equal(isCoordName('Liljeholmen'), false);
  assert.equal(isCoordName('Gamla vägen 12, Sjöbo'), false);
});

test('latestOfSameRide: tre tåg till samma buss 511 blir det senaste (Lund C–Örkelljunga)', async () => {
  const { latestOfSameRide } = await import('../lib/plan.mjs');
  const P = (name, time) => ({ name, time, date: '2026-12-11' });
  const ride = (line, from, to) => ({ kind: 'ride', mode: 'bus', line, from, to, minutes: 10 });
  const trip = (dep, legs, extra = {}) => ({ dep, arr: '09:57', depDate: '2026-12-11', changes: legs.length - 1, legs, ...extra });
  const bus = () => ride('Regionbuss 511', P('Hässleholm C', '09:23'), P('Örkelljunga Hjälmsjö', '09:57'));
  const a = trip('07:49', [ride('Pågatåg 1208', P('Lund C', '07:49'), P('Hässleholm C', '08:40')), bus()]);
  const b = trip('07:54', [ride('Öresundståg 1022', P('Lund C', '07:54'), P('Helsingborg C', '08:30')), ride('Buss SE 10', P('Helsingborg C', '08:37'), P('Örkelljunga', '09:35'))]);
  const c = trip('08:11', [ride('Öresundståg 1024', P('Lund C', '08:11'), P('Hässleholm C', '08:44')), bus()]);
  const d = trip('08:41', [ride('Öresundståg 1028', P('Lund C', '08:41'), P('Hässleholm C', '09:14')), bus()]);
  assert.deepEqual(latestOfSameRide([a, b, c, d]).map((t) => t.dep), ['07:54', '08:41']);
  // En resa som inte går att hinna ger plats för en som går.
  const dx = { ...d, unreachable: true };
  assert.deepEqual(latestOfSameRide([a, c, dx]).map((t) => t.dep), ['08:11']);
});

test('Fler resor: svaret har next, och more hämtar sex efter den sista', async () => {
  const { laterFrom, appendTrips, safeEnd } = await import('../lib/plan.mjs');
  const urls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    urls.push(u);
    if (u.includes('/location.name?input=Karlstad')) {
      return new Response(JSON.stringify({ stopLocationOrCoordLocation: [{ StopLocation: { extId: '740000006', name: 'Karlstad Centralstation' } }] }));
    }
    if (u.includes('/trip?')) return new Response(JSON.stringify({ Trip: [karlstadTrip] }));
    return new Response('{}', { status: 404 });
  };
  const post = (body) =>
    onRequest({
      request: new Request('https://alltiditid.se/api/trafik?action=plan', { method: 'POST', body: JSON.stringify(body) }),
      env: { TRAFIKLAB_RESROBOT_KEY: 'rr' },
      waitUntil() {},
    });
  const first = await (await post({ to: 'Karlstad', fromId: '740098001', fromName: 'Herrängens gård' })).json();
  // Resan börjar med promenaden 17:02 (ResRobots time= är när man går): nästa sökning börjar
  // 17:03, så att en buss strax efter inte hoppas över (veckosvepet 14 dec; var 17:07).
  assert.deepEqual(first.next, { origin: 'originId=740098001', dest: 'destId=740000006', from: '', to: 'Karlstad Centralstation', date: '2026-11-26', time: '17:03' });
  urls.length = 0;
  const more = await post({ more: first.next });
  assert.equal(more.status, 200);
  const page = await more.json();
  assert.equal(page.trips.length, 1);
  const trip = urls.find((u) => u.includes('/trip?'));
  assert.ok(trip.includes('originId=740098001&destId=740000006&date=2026-11-26&time=17:03&numF=6'));
  assert.ok(!urls.some((u) => u.includes('location.name')), 'inga nya platssökningar');
  // Bara serverns egna former tas emot.
  assert.equal((await post({ more: { ...first.next, origin: 'originId=1&accessId=x' } })).status, 400);
  assert.equal(safeEnd('destCoordLat=59.3&destCoordLong=18.06', 'dest'), 'destCoordLat=59.3&destCoordLong=18.06');
  assert.equal(safeEnd('destId=740000006&x=1', 'dest'), '');
  // Över midnatt.
  assert.deepEqual(laterFrom([{ depDate: '2026-12-11', legs: [{ kind: 'ride', from: { time: '23:59', date: '2026-12-11' } }] }]), { date: '2026-12-12', time: '00:00' });
  // Samma resa två gånger blir en.
  assert.equal(appendTrips(page.trips, page.trips).length, 1);
});

test('bytestid 9 min: 08:11 med 39 min väntan i Hässleholm blir 08:41 med 9 min', async () => {
  const { longWait, withLaterStart } = await import('../lib/plan.mjs');
  const P = (name, time, id) => ({ name, time, rtTime: '', date: '2026-12-11', track: '', ...(id ? { id } : {}) });
  const ride = (line, from, to, mode = 'train') => ({ kind: 'ride', mode, line, from, to, minutes: 30, cancelled: false });
  const trip = {
    dep: '08:11', arr: '09:57', depDate: '2026-12-11', arrDate: '2026-12-11', minutes: 106, changes: 1,
    legs: [
      ride('Öresundståg 1024', P('Lund C', '08:11', '740000120'), P('Hässleholm C', '08:44', '740000086')),
      { kind: 'walk', transfer: true, from: P('Hässleholm C', '08:44', '740000086'), to: P('Hässleholm C', '09:23', '740000086'), minutes: 12, meters: 100 },
      ride('Regionbuss 511', P('Hässleholm C', '09:23', '740000086'), P('Örkelljunga Hjälmsjö', '09:57', '740012345'), 'bus'),
    ],
  };
  const info = longWait(trip);
  assert.equal(info.stop.id, '740000086');
  assert.deepEqual(info.latest, { date: '2026-12-11', time: '09:14' });
  assert.equal(info.wait, 39);
  const prefix = { dep: '08:41', depDate: '2026-12-11', legs: [ride('Öresundståg 1028', P('Lund C', '08:41', '740000120'), P('Hässleholm C', '09:14', '740000086'))] };
  const better = withLaterStart(trip, info, prefix);
  assert.equal(better.dep, '08:41');
  assert.equal(better.minutes, 76);
  assert.equal(better.changes, 1);
  assert.deepEqual(better.legs.map((l) => (l.kind === 'ride' ? l.line : `byte ${l.minutes}`)), ['Öresundståg 1028', 'byte 9', 'Regionbuss 511']);
  // För sent framme, eller inte senare än förut: ingen ändring.
  const late = { ...prefix, legs: [ride('X', P('Lund C', '08:50', '740000120'), P('Hässleholm C', '09:18', '740000086'))] };
  assert.equal(withLaterStart(trip, info, late), null);
  const early = { ...prefix, legs: [ride('Y', P('Lund C', '07:40', '740000120'), P('Hässleholm C', '08:20', '740000086'))] };
  assert.equal(withLaterStart(trip, info, early), null);
  // Kort väntan: inget att leta efter.
  const short = { ...trip, legs: [trip.legs[0], { ...trip.legs[1] }, ride('Regionbuss 511', P('Hässleholm C', '08:56', '740000086'), P('Örkelljunga', '09:30'), 'bus')] };
  assert.equal(longWait(short), null);
});

test('action=plan: lång väntan vid bytet ger ett anrop till och ett senare tåg', async () => {
  const L = (type, from, fromId, dep, to, toId, arr, product, extra = {}) => ({
    type, Origin: { name: from, extId: fromId, time: `${dep}:00`, date: '2026-12-11' }, Destination: { name: to, extId: toId, time: `${arr}:00`, date: '2026-12-11' },
    ...(product ? { Product: [product] } : {}), ...extra,
  });
  const train = (n) => ({ catCode: 1, catOutL: 'Öresundståg', displayNumber: String(n), operator: 'Skånetrafiken' });
  const bus = { catCode: 7, catOutL: 'Regionbuss', displayNumber: '511', operator: 'Skånetrafiken' };
  const full = { duration: 'PT1H46M', LegList: { Leg: [
    L('JNY', 'Lund C', '740000120', '08:11', 'Hässleholm C', '740000086', '08:44', train(1024), { duration: 'PT33M' }),
    L('TRSF', 'Hässleholm C', '740000086', '08:44', 'Hässleholm C', '740000086', '08:56', null, { duration: 'PT12M' }),
    L('JNY', 'Hässleholm C', '740000086', '09:23', 'Örkelljunga Hjälmsjö', '740012345', '09:57', bus, { duration: 'PT34M' }),
  ] } };
  const part = { duration: 'PT33M', LegList: { Leg: [L('JNY', 'Lund C', '740000120', '08:41', 'Hässleholm C', '740000086', '09:14', train(1028), { duration: 'PT33M' })] } };
  const urls = [];
  globalThis.fetch = async (url) => {
    const u = String(url);
    urls.push(u);
    if (u.includes('/location.name?')) return new Response(JSON.stringify({ stopLocationOrCoordLocation: [{ StopLocation: { extId: '740012345', name: 'Örkelljunga Hjälmsjö' } }] }));
    if (u.includes('/trip?') && u.includes('destId=740000086')) return new Response(JSON.stringify({ Trip: [part] }));
    if (u.includes('/trip?')) return new Response(JSON.stringify({ Trip: [full] }));
    return new Response('{}', { status: 404 });
  };
  const res = await onRequest({
    request: new Request('https://alltiditid.se/api/trafik?action=plan', { method: 'POST', body: JSON.stringify({ to: 'Örkelljunga Hjälmsjö', fromId: '740000120', fromName: 'Lund C', date: '2026-12-11', time: '08:00' }) }),
    env: { TRAFIKLAB_RESROBOT_KEY: 'rr' },
    waitUntil() {},
  });
  const body = await res.json();
  assert.equal(body.trips.length, 1);
  assert.equal(body.trips[0].dep, '08:41');
  assert.equal(body.trips[0].legs[0].line.endsWith('1028'), true);
  const extra = urls.filter((u) => u.includes('destId=740000086'));
  assert.equal(extra.length, 1);
  assert.ok(extra[0].includes('originId=740000120') && extra[0].includes('time=09:14') && extra[0].includes('searchForArrival=1'));
});
