import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/trafik.js';
import { BACKFILL_DAYS, hourRows, missingHours, statsFor, summarizeTrains, trainDetails, trainHeadline, trainKind, trainRowNote } from '../lib/trainStats.mjs';
import { board, localAt, minuteNow } from './helpers.mjs';

const days = (values, ident = '535') =>
  values.map((v, i) => ({ hour: '08', day: `2026-12-${String(i + 1).padStart(2, '0')}`, trains: `${ident} 12 ${v}` }));
const statsOf = (values) => summarizeTrains(days(values))['08|535'];

test('nästan alltid 6 min sen är jämn, inte högrisk', () => {
  const s = statsOf([6, 6, 5, 7, 6, 6, 5, 6, 7, 6, 6, 5]);
  assert.equal(trainKind(s), 'steady');
  assert.equal(trainHeadline(s), 'Går nästan alltid cirka 6 min sent');
  assert.equal(trainHeadline(s, 'sv', 'arr'), 'Nästan alltid cirka 6 min sent framme');
  assert.equal(trainRowNote(s, 'en'), 'Almost always leaves about 6 min late');
});

test('oftast i tid men ibland väldigt sen är högrisk', () => {
  const s = statsOf([0, 0, 1, 0, 45, 0, 0, 22, 0, 0, 1, 64]);
  assert.equal(s.mid, 0);
  assert.equal(trainKind(s), 'risky');
  assert.equal(trainHeadline(s), 'Högrisk: går minst 15 min sent 3 av 12 gånger');
  assert.equal(trainHeadline(s, 'sv', 'arr'), 'Högrisk: minst 15 min sent framme 3 av 12 gånger');
  assert.equal(trainDetails(s), 'Sent 3 av 12 gånger, oftast 22–64 min.');
  assert.deepEqual(s.bars, [9, 0, 0, 1, 2]);
});

test('en enda jätteförsening gör den inte till högrisk', () => {
  const s = statsOf([0, 0, 1, 0, 90, 0, 0, 0, 0, 0]);
  assert.equal(trainKind(s), 'ontime');
  assert.equal(trainRowNote(s), '');
  assert.equal(trainHeadline(s), 'Brukar gå i tid: 9 av 10 gånger');
});

test('ofta inställd är högrisk, också när den aldrig har gått', () => {
  assert.equal(trainHeadline(statsOf([0, 0, 'x', 0, 0, 'x', 0, 0, 0, 0])), 'Högrisk: inställt 2 av 10 gånger');
  assert.equal(trainHeadline(statsOf([20, 0, 'x', 0, 0, 0, 0, 0, 0, 0])), 'Högrisk: går minst 15 min sent eller är inställt 2 av 10 gånger');
  const never = statsOf(Array(10).fill('x'));
  assert.equal(trainKind(never), 'risky');
  assert.equal(trainDetails(never), 'Inställt 10 gånger.');
});

test('få mätningar ger inget omdöme, och under fem visas inget', () => {
  assert.equal(statsOf([6, 6, 6, 6]), undefined);
  const s = statsOf([6, 6, 6, 6, 0]);
  assert.equal(trainKind(s), 'few');
  assert.equal(trainRowNote(s), '');
  assert.equal(trainHeadline(s), 'Har gått sent 4 av 5 gånger');
});

test('annonseringar blir rader per station, timme och svensk dag', () => {
  const a = (ident, planned, actual, more = {}) => ({ AdvertisedTrainIdent: ident, LocationSignature: 'Lu', AdvertisedTimeAtLocation: planned, ...(actual ? { TimeAtLocation: actual } : {}), ...more });
  const rows = hourRows(
    [
      a('535', '2026-12-23T08:12:00.000+01:00', '2026-12-23T08:18:00.000+01:00'),
      a('535', '2026-12-23T08:12:00.000+01:00', null, { Canceled: true }), // dubblett: det som gick gäller
      a('900', '2026-12-23T08:20:00.000+01:00', null, { Canceled: true }),
      a('901', '2026-12-23T08:30:00.000+01:00', null), // okänt: räknas inte
      a('902', '2026-12-23T08:40:00.000+01:00', '2026-12-23T08:40:00.000+01:00', { Deleted: true }),
      a('94', '2026-12-23T23:30:00Z', '2026-12-24T00:10:00Z'),
    ],
    () => '2026-12-24T00:30'
  );
  assert.deepEqual(rows, [
    ['Lu', '08', '2026-12-23', '535 12 6;900 20 x'],
    ['Lu', '00', '2026-12-24', '94 30 40'],
  ]);
});

test('tåget måste gå ungefär samma minut', () => {
  const all = summarizeTrains(days([6, 6, 6, 6, 6]));
  assert.equal(statsFor(all, ['', '535'], '2026-12-24T08:14').n, 5);
  assert.equal(statsFor(all, ['535'], '2026-12-24T08:40'), null);
  assert.equal(statsFor(all, ['535'], '2026-12-24T09:12'), null);
});

test('saknade timmar: äldst först, och inte de senaste sex timmarna', () => {
  const now = Date.parse('2026-12-24T12:30:00Z');
  const all = missingHours([], now);
  assert.equal(all.length, BACKFILL_DAYS * 48);
  assert.equal(all.at(-1), '2026-12-24T05|A');
  assert.deepEqual(missingHours(all.slice(1), now), [all[0]]);
});

function d1() {
  const db = new DatabaseSync(':memory:');
  const statement = (sql, args = []) => ({
    sql,
    args,
    bind: (...a) => statement(sql, a),
    run: async () => db.prepare(sql).run(...args),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  return { raw: db, prepare: (sql) => statement(sql), batch: async (list) => list.map((s) => db.prepare(s.sql).run(...s.args)) };
}

const json = (x) => new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json' } });

test('hämtningen sparar en timme i taget, och tavlan visar statistiken för rätt tåg', async () => {
  const db = d1();
  const env = { HISTORY: db, TRAFIKVERKET_API_KEY: 'tv', TRAFIKLAB_REALTIME_API_KEY: 'rt' };
  const at = minuteNow();
  const planned = localAt(at, 30);
  const realFetch = globalThis.fetch;
  let fail = true;
  const asked = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input.url || input);
    const q = String(init?.body || '');
    if (url.includes('trafikverket') && q.includes('TrainStation"')) {
      return json({ RESPONSE: { RESULT: [{ TrainStation: [{ LocationSignature: 'Lu', AdvertisedLocationName: 'Statstad C', AdvertisedShortLocationName: 'Statstad C' }] }] } });
    }
    if (url.includes('trafikverket') && q.includes('limit="10000"')) {
      if (fail) return new Response('fel', { status: 500 });
      asked.push(/ActivityType" value="(\w+)/.exec(q)[1]);
      const start = /GTE name="AdvertisedTimeAtLocation" value="([^"]+)"/.exec(q)[1];
      return json({ RESPONSE: { RESULT: [{ TrainAnnouncement: [{ AdvertisedTrainIdent: '535', LocationSignature: 'Lu', AdvertisedTimeAtLocation: start, TimeAtLocation: new Date(Date.parse(start) + 6 * 60_000).toISOString() }] }] } });
    }
    if (url.includes('trafikverket')) return json({ RESPONSE: { RESULT: [{}] } });
    if (url.includes('realtime-api.trafiklab.se')) {
      return json({
        stops: [{ id: '740000997', name: 'Statstad C' }],
        departures: [
          { scheduled: planned, realtime: planned, delay: 0, canceled: false, is_realtime: true, route: { designation: '535', transport_mode: 'TRAIN', direction: 'Målby', name: 'SJ Snabbtåg' }, trip: { trip_id: 't1', start_date: planned.slice(0, 10), technical_number: 535 }, agency: { name: 'SJ' }, stop: { id: '740000997', name: 'Statstad C' } },
        ],
      });
    }
    return new Response('{}', { status: 404 });
  };
  const collect = async () => {
    const res = await onRequest({ request: new Request('https://alltiditid.se/api/trafik?action=tagstatistik'), env, waitUntil() {} });
    return { status: res.status, body: await res.json() };
  };
  try {
    const bad = await collect();
    assert.equal(bad.status, 502);
    assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM train_hours_done').get().n, 0, 'ett fel markerar inte timmen som hämtad');
    fail = false;
    const first = await collect();
    assert.equal(first.body.left, BACKFILL_DAYS * 48 - 1);
    assert.equal(first.body.stations, 1);
    const second = await collect();
    assert.equal(second.body.hour, first.body.hour);
    assert.deepEqual([first.body.dir, second.body.dir], ['D', 'A']);
    assert.deepEqual(asked, ['Avgang', 'Ankomst'], 'avgångar och ankomster hämtas var för sig');
    assert.match(db.raw.prepare('SELECT trains FROM train_hours LIMIT 1').get().trains, /^535 00 6$/);

    db.raw.exec('DELETE FROM train_hours');
    const ins = db.raw.prepare('INSERT INTO train_hours VALUES (?, ?, ?, ?, ?)');
    for (let i = 1; i <= 12; i++) {
      ins.run('Lu', 'D', planned.slice(11, 13), localAt(at, -i * 1440).slice(0, 10), `535 ${planned.slice(14, 16)} 6`);
      ins.run('Lu', 'A', planned.slice(11, 13), localAt(at, -i * 1440).slice(0, 10), `535 ${planned.slice(14, 16)} ${i % 3 ? 0 : 40}`);
    }
    const { body } = await board('action=departures&stopId=740000997&stopName=Statstad%20C&mode=all&direction=departures', env);
    const row = body.departures.find((d) => d.trainNumber === '535');
    assert.ok(row, JSON.stringify(body).slice(0, 400));
    assert.equal(row.trainStats.n, 12);
    assert.equal(trainKind(row.trainStats), 'steady', 'tavlan räknar avgångarna, inte ankomsterna');

    const arrival = async (qs) => (await onRequest({ request: new Request(`https://alltiditid.se/api/trafik?action=ankomststatistik&${qs}`), env, waitUntil() {} })).json();
    const hhmm = planned.slice(11, 16);
    const { stats } = await arrival(`number=535&station=Statstad%20Centralstation&time=${hhmm}`);
    assert.equal(trainHeadline(stats, 'sv', 'arr'), 'Högrisk: minst 15 min sent framme 4 av 12 gånger');
    assert.equal((await arrival(`number=999&station=Statstad%20C&time=${hhmm}`)).stats, null);
    assert.equal((await arrival('number=535&station=Ingenstans&time=08:12')).stats, null);
    assert.ok((await arrival('number=535&station=Statstad%20C&time=25:00')).error);
  } finally {
    globalThis.fetch = realFetch;
  }
});
