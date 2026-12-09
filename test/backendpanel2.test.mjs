// Backendpanelen 9 dec 2026, del A och runda 2: fält och fel mellan källor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapTrips, missedTransfer, rideFlags } from '../lib/plan.mjs';
import { announcementNotes, viaSignatures } from '../lib/trainNotes.mjs';
import { enturBoard } from '../lib/entur.mjs';
import { avinorBoard } from '../lib/avinor.mjs';
import { board, localAt, minuteNow } from './helpers.mjs';

const pt = (name, time, rtTime, date = '2026-12-10') => ({ name, time: `${time}:00`, ...(rtTime ? { rtTime: `${rtTime}:00`, rtDate: date } : {}), date });
const ride = (from, to, extra = {}) => ({ type: 'JNY', Origin: from, Destination: to, duration: 'PT10M', Product: [{ name: 'Buss 1', catOut: 'BUS', num: '1' }], direction: 'X', ...extra });

test('resan: bytet hinns inte med levande tider, restid ur levande tider', () => {
  const trip = {
    duration: 'PT33M',
    LegList: { Leg: [ride(pt('A', '07:50'), pt('B', '08:10', '08:22')), ride(pt('B', '08:15'), pt('C', '08:45'))] },
  };
  const [t] = mapTrips({ Trip: [trip] });
  assert.equal(t.unreachable, true);
  assert.equal(t.minutes, 55);
  const ok = { duration: 'PT55M', LegList: { Leg: [ride(pt('A', '07:50'), pt('B', '08:10')), ride(pt('B', '08:15'), pt('C', '08:45'))] } };
  assert.equal(mapTrips({ Trip: [ok] })[0].unreachable, undefined);
  assert.equal(mapTrips({ Trip: [{ ...ok, reachable: false }] })[0].unreachable, true);
  assert.equal(missedTransfer([]), false);
});

test('resan: ersättningstrafik och beställningstrafik från ResRobot', () => {
  assert.deepEqual(rideFlags({ JourneyStatus: 'R' }), { replacement: true });
  const f = rideFlags({ Notes: { Note: [{ key: 'XB', type: 'A', value: 'Förbeställ resan senast 1 h innan' }, { key: 'WI', type: 'A', value: 'Wifi' }] } });
  assert.equal(f.booking, true);
  assert.equal(f.notes.length, 1);
});

test('tåg: delning, bokningskrav, preliminär prognos och via', () => {
  const n = announcementNotes({
    ActivityType: 'Avgang',
    AdvertisedTimeAtLocation: '2026-12-10T08:00:00.000+01:00',
    EstimatedTimeAtLocation: '2026-12-10T08:20:00.000+01:00',
    EstimatedTimeIsPreliminary: true,
    OtherInformation: [{ Description: 'Främre delen går till Uppsala.' }, { Description: 'Trafikeras av SJ' }],
    Booking: [{ Description: 'Obligatorisk platsbokning' }],
  });
  assert.equal(n.prelim, true);
  assert.ok(n.texts.includes('Främre delen går till Uppsala'));
  assert.ok(!n.texts.some((x) => /Trafikeras/.test(x)));
  assert.ok(n.texts.includes('Obligatorisk platsbokning'));
  assert.deepEqual(viaSignatures({ ViaToLocation: [{ LocationName: 'Hpbg', Priority: 1, Order: 1 }, { LocationName: 'Hr', Priority: 1, Order: 0 }] }), ['Hr', 'Hpbg']);
});

test('Norge: trängsel och osäker prognos från Entur', () => {
  const data = { data: { stopPlace: { name: 'Oslo S', estimatedCalls: [{
    aimedDepartureTime: '2030-01-01T10:00:00+01:00', expectedDepartureTime: '2030-01-01T10:10:00+01:00', realtime: true, cancellation: false,
    predictionInaccurate: true, occupancyStatus: 'standingRoomOnly', quay: { publicCode: '4' }, destinationDisplay: { frontText: 'Bergen' },
    serviceJourney: { id: 'x', transportMode: 'rail', line: { publicCode: 'F4', transportMode: 'rail', authority: { name: 'Vy' } } },
    situations: [{ summary: [{ value: 'Buss for tog', language: 'no' }], advice: [{ value: 'Følg skilting', language: 'no' }] }],
  }] } } };
  const [row] = enturBoard(data, 'departures', '2030-01-01T09:00', (iso) => iso.slice(0, 16));
  assert.equal(row.occupancy, 'full');
  assert.equal(row.prelim, true);
  assert.match(row.deviation, /Buss for tog – Følg skilting/);
});

test('Oslo: bagageband på ankomster och statuskod N', () => {
  const xml = `<flights><flight uniqueID="1"><airline>SK</airline><flight_id>SK 4413</flight_id><dom_int>D</dom_int>
    <schedule_time>2030-01-01T10:00:00Z</schedule_time><arr_dep>A</arr_dep><airport>BGO</airport>
    <status code="N" time="2030-01-01T09:00:00Z"/><belt_number>3</belt_number></flight></flights>`;
  const [f] = avinorBoard(xml, 'arrivals', '2030-01-01T09:00');
  assert.equal(f.belt, '3');
  assert.equal(f.statusText, 'Ny information');
});

test('busshållplats bredvid stationen får inte stationens tåg', async () => {
  const now = minuteNow();
  const t = (m) => localAt(now, m);
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('realtime-api.trafiklab.se/v1/departures/')) {
      return new Response(JSON.stringify({ stops: [{ id: '740000002', name: 'Halmstad busstation' }], departures: [{
        scheduled: t(5), realtime: t(5), canceled: false, is_realtime: true,
        route: { name: 'Buss', designation: '10', transport_mode: 'BUS', direction: 'Centrum' },
        trip: { trip_id: 'A' }, agency: { name: 'Hallandstrafiken' }, stop: { lat: 56.67, lon: 12.86 }, alerts: [],
      }] }));
    }
    if (u.includes('trafikinfo.trafikverket.se')) {
      const body = String(init && init.body);
      if (body.includes('TrainStation')) {
        return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainStation: [{ LocationSignature: 'Hd', AdvertisedLocationName: 'Halmstad C', AdvertisedShortLocationName: 'Halmstad' }] }] } }));
      }
      return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainAnnouncement: [{
        AdvertisedTrainIdent: '171', AdvertisedTimeAtLocation: new Date(now.getTime() + 20 * 60000).toISOString(), ActivityType: 'Avgang', LocationSignature: 'Hd', Advertised: true, ProductInformation: [{ Description: 'SJ Regional' }],
      }] }] } }));
    }
    return new Response('{}', { status: 404 });
  };
  const { body } = await board('action=departures&stopId=740000002&stopName=Halmstad%20busstation&mode=all&direction=departures', {
    TRAFIKLAB_REALTIME_API_KEY: 'rt', TRAFIKVERKET_API_KEY: 'tv',
  });
  assert.ok(!body.departures.some((d) => d.trainNumber === '171'), 'inget tåg på busstavlan');
});
