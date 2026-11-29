import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowKm, parseRoute, roundPoint } from '../lib/drive.mjs';

test('platsen avrundas innan den skickas', () => {
  assert.deepEqual(roundPoint({ lat: 55.70584, lon: 13.18672 }, 3), { lat: 55.706, lon: 13.187 });
  assert.equal(roundPoint({ lat: 'x', lon: 1 }, 3), null);
});

test('Geoapify-svaret blir minuter och km', () => {
  assert.deepEqual(parseRoute({ features: [{ properties: { time: 1075, distance: 15432 } }] }), { minutes: 18, km: 15.4 });
  assert.equal(parseRoute({ features: [] }), null);
  assert.equal(parseRoute(null), null);
});

test('fågelvägen Lund–Malmö är ungefär 16 km', () => {
  const km = crowKm({ lat: 55.7058, lon: 13.1867 }, { lat: 55.609, lon: 13.0007 });
  assert.ok(km > 14 && km < 18, String(km));
});

import { onRequest } from '../functions/api/trafik.js';

async function drive(body, env = { GEOAPIFY_KEY: 'k' }) {
  const res = await onRequest({
    request: new Request('https://alltiditid.se/api/trafik?action=drive', { method: 'POST', body: JSON.stringify(body) }),
    env,
    waitUntil() {},
  });
  return { status: res.status, body: await res.json() };
}

test('action=drive räknar körtid med avrundad start och skickar inte exakt plats', async () => {
  const seen = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    return new Response(JSON.stringify({ features: [{ properties: { time: 1080, distance: 15000 } }] }), { status: 200 });
  };
  try {
    const r = await drive({ from: { lat: 55.705841, lon: 13.186722 }, to: { lat: 55.7056, lon: 13.1866 } });
    assert.equal(r.status, 200);
    assert.equal(r.body.minutes, 18);
    assert.equal(r.body.traffic, false);
    assert.ok(seen[0].includes('waypoints=55.706,13.187|55.7056,13.1866'), seen[0]);
    assert.ok(!seen[0].includes('55.705841'));
  } finally {
    globalThis.fetch = orig;
  }
});

test('action=drive kräver POST och platser i Sverige', async () => {
  const outside = await drive({ from: { lat: 48.85, lon: 2.35 }, to: { lat: 55.7, lon: 13.18 } });
  assert.equal(outside.status, 400);
  const noKey = await drive({ from: { lat: 55.7, lon: 13.18 }, to: { lat: 55.6, lon: 13.0 } }, {});
  assert.equal(noKey.status, 503);
});
