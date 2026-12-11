// Lund C 11 dec 2026: Öresundståg med Trafiklabs linjenummer (805) och slutstation (Østerport)
// ska visa tågnumret och slutstationen som stationens skylt (1035, Köpenhamn H).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board, localAt, minuteNow } from './helpers.mjs';
import { modeMatches } from '../lib/modeMemory.ts';

const now = minuteNow();
const t = (m) => localAt(now, m, 0);
const iso = (m) => new Date(now.getTime() + m * 60000).toISOString();

const departures = [
  {
    scheduled: t(10), realtime: t(10), delay: 0, canceled: false, is_realtime: true,
    route: { name: 'Ø Kalmar - Lund - København 805', designation: '805', transport_mode: 'TRAIN', direction: 'Østerport' },
    trip: { trip_id: 'O1', technical_number: 1035 }, agency: { name: 'Skånetrafiken' }, alerts: [],
  },
];

function mockFetch() {
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('realtime-api.trafiklab.se/v1/departures/')) {
      return new Response(JSON.stringify({ stops: [{ id: '1', name: 'Teststation' }], departures }));
    }
    if (u.includes('trafikverket')) {
      const body = opts.body || '';
      if (body.includes('TrainStation')) {
        return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainStation: [
          { LocationSignature: 'Tst', AdvertisedLocationName: 'Teststation' },
          { LocationSignature: 'Dk.kh', AdvertisedLocationName: 'Köpenhamn H' },
        ] }] } }));
      }
      return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainAnnouncement: [
        { AdvertisedTrainIdent: '1035', AdvertisedTimeAtLocation: iso(10), TrackAtLocation: '1', ToLocation: [{ LocationName: 'Dk.kh', Order: 0 }], ProductInformation: [{ Description: 'Öresundståg' }] },
      ] }] } }));
    }
    return new Response('{}', { status: 404 });
  };
}

test('Öresundståg: tågnummer och slutstation från Trafikverket', async () => {
  mockFetch();
  const { body } = await board('action=departures&stopId=740000998&stopName=Teststation&mode=all&direction=departures', { TRAFIKLAB_REALTIME_API_KEY: 'rt', TRAFIKVERKET_API_KEY: 'tv' });
  const trains = body.departures.filter((d) => d.transportMode === 'train');
  assert.equal(trains.length, 1, 'samma tåg en gång');
  assert.equal(trains[0].trainNumber, '1035');
  assert.match(trains[0].line, /1035$/);
  assert.equal(trains[0].destination, 'Köpenhamn H');
});

test('"Tåg" visar Pågatåg men inte SL:s pendeltåg', () => {
  assert.ok(modeMatches({ transportMode: 'commuter', line: 'Pågatåg 1258', operator: 'Skånetrafiken' }, 'train'));
  assert.ok(!modeMatches({ transportMode: 'commuter', line: 'Pendeltåg 41', operator: 'SL' }, 'train'));
  assert.ok(modeMatches({ transportMode: 'commuter', line: 'Pendeltåg 41', operator: 'SL' }, 'commuter'));
  assert.ok(!modeMatches({ transportMode: 'bus', line: 'Buss 1' }, 'train'));
});
