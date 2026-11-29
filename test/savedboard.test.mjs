// Reservtavla: när källorna inte svarar (t.ex. slut på kvoten) visas senast kända tavla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board, localAt, minuteNow } from './helpers.mjs';

const now = minuteNow();
const bus = {
  scheduled: localAt(now, 5), realtime: localAt(now, 5), delay: 0, canceled: false, is_realtime: true,
  route: { name: 'Buss', designation: '4', transport_mode: 'BUS', direction: 'Gullmarsplan' },
  trip: { trip_id: 'X1' }, agency: { name: 'Skånetrafiken' }, stop: { lat: 55.7, lon: 13.19 }, alerts: [],
};

test('tavlan visar den sparade versionen märkt stale när Trafiklab inte svarar', async () => {
  // Enkel Cloudflare-cache i minnet.
  const store = new Map();
  globalThis.caches = {
    default: {
      async match(req) { const r = store.get(req.url); return r ? r.clone() : undefined; },
      async put(req, res) { store.set(req.url, res.clone()); },
    },
  };
  let up = true;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('realtime-api.trafiklab.se/v1/departures/')) {
      if (!up) return new Response('quota', { status: 429 });
      return new Response(JSON.stringify({ stops: [{ id: '740000120', name: 'Lund C' }], departures: [bus] }));
    }
    return new Response('{}', { status: 404 });
  };
  const qs = 'action=departures&stopId=740000120&stopName=Lund%20C&mode=all&direction=departures';
  try {
    const first = await board(qs, { TRAFIKLAB_REALTIME_API_KEY: 'rt' });
    assert.equal(first.status, 200);
    assert.equal(first.body.departures.length, 1);
    assert.ok(!first.body.stale);

    // Den korta cachen tas bort, som när de 30 sekunderna gått. Källan svarar inte längre.
    for (const k of [...store.keys()]) if (!k.includes('tavla-sparad')) store.delete(k);
    up = false;
    const second = await board(qs, { TRAFIKLAB_REALTIME_API_KEY: 'rt' });
    assert.equal(second.status, 200);
    assert.equal(second.body.stale, true);
    assert.equal(second.body.updatedAt, first.body.updatedAt);
    assert.equal(second.body.departures.length, 1);

    // Utan sparad tavla blir det fel som förut.
    store.clear();
    const third = await board(qs, { TRAFIKLAB_REALTIME_API_KEY: 'rt' });
    assert.equal(third.status, 502);
  } finally {
    delete globalThis.caches;
  }
});
