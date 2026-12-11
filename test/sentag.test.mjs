// Lund C 11 dec 2026: 1024 ordinarie 08:11, ny tid 08:24, försvann 08:20. Ett tåg som inte gått
// ska stå kvar som "Inväntar avgång" tills Trafikverket säger att det gått.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board, localAt, minuteNow } from './helpers.mjs';

const now = minuteNow();
const t = (m) => localAt(now, m, 0);
const iso = (m) => new Date(now.getTime() + m * 60000).toISOString();
const train = (id, num, sched, real) => ({
  scheduled: t(sched), realtime: t(real), delay: (real - sched) * 60, canceled: false, is_realtime: true,
  route: { name: 'Ø Kalmar - Lund - København ' + id, designation: id, transport_mode: 'TRAIN', direction: 'Kalmar C' },
  trip: { trip_id: 'T' + num, technical_number: num }, agency: { name: 'Skånetrafiken' }, alerts: [],
});

function mockFetch() {
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('realtime-api.trafiklab.se/v1/departures/')) {
      return new Response(JSON.stringify({ stops: [{ id: '1', name: 'Teststation' }], departures: [train('803', 1024, -12, -3), train('805', 1035, -10, -4)] }));
    }
    if (u.includes('trafikverket')) {
      if ((opts.body || '').includes('TrainStation')) {
        return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainStation: [{ LocationSignature: 'Tst', AdvertisedLocationName: 'Teststation' }] }] } }));
      }
      return new Response(JSON.stringify({ RESPONSE: { RESULT: [{ TrainAnnouncement: [
        // Inte gått: väntad för 3 min sedan, ingen faktisk tid.
        { AdvertisedTrainIdent: '1024', AdvertisedTimeAtLocation: iso(-12), EstimatedTimeAtLocation: iso(-3) },
        // Har gått.
        { AdvertisedTrainIdent: '1035', AdvertisedTimeAtLocation: iso(-10), EstimatedTimeAtLocation: iso(-4), TimeAtLocation: iso(-4) },
      ] }] } }));
    }
    return new Response('{}', { status: 404 });
  };
}

test('sent tåg som inte gått står kvar som Inväntar avgång', async () => {
  mockFetch();
  const { body } = await board('action=departures&stopId=740000997&stopName=Teststation&mode=all&direction=departures', { TRAFIKLAB_REALTIME_API_KEY: 'rt', TRAFIKVERKET_API_KEY: 'tv' });
  const waiting = body.departures.find((d) => d.trainNumber === '1024');
  assert.ok(waiting, 'tåget finns kvar');
  assert.equal(waiting.pending, true);
  assert.match(waiting.deviation, /Inväntar avgång/);
  const gone = body.departures.find((d) => d.trainNumber === '1035');
  assert.ok(!gone || !gone.pending, 'ett tåg som gått märks inte');
});
