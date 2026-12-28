import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleTrainPages, onRequest } from '../functions/api/trafik.js';
import { MAX_STAT_STOPS, fillShell, indexPage, missingPage, routePage, routeSlug, statStops, stationSlug, trainPage, trainPath, trainRecord, trainSitemap } from '../lib/trainPage.mjs';
import { pickRun, trainJourney } from '../lib/trains.mjs';
import { localAt, minuteNow } from './helpers.mjs';

const part = (scheduled) => ({ scheduled, delay: 0 });
const JOURNEY = {
  number: '535',
  product: 'SJ Snabbtåg',
  operator: 'SJ',
  stops: [
    { signature: 'Cst', name: 'Stockholm C', departure: part('08:20') },
    { signature: 'Lu', name: 'Lund C', arrival: part('12:20'), departure: part('12:22') },
    { signature: 'M', name: 'Malmö C', arrival: part('12:35') },
  ],
};
const day = (i) => `2026-12-${String(i + 1).padStart(2, '0')}`;
const measured = (i, minute, values, number = '535') => values.map((v, k) => ({ i, day: day(k), part: `${number} ${minute} ${v};99 01 0` }));
const RISKY = [0, 0, 1, 0, 45, 0, 0, 22, 0, 0, 1, 64];
const record = (number = '535', values = RISKY, dep = '08:20') =>
  trainRecord(
    { ...JOURNEY, number, stops: JOURNEY.stops.map((s, i) => (i ? s : { ...s, departure: part(dep) })) },
    [...measured(1, '20', values.map((v) => (v === 'x' ? v : 0)), number), ...measured(2, '35', values, number)],
    { km: 600, long: true, slugs: new Set(['malmo-centralstation']) }
  );

test('adresserna: tåg, sträcka, sitemap och skräp', () => {
  assert.deepEqual(trainPath('/tag'), { kind: 'index', key: '' });
  assert.deepEqual(trainPath('/tag/'), { kind: 'index', key: '' });
  assert.deepEqual(trainPath('/tag/535/'), { kind: 'train', key: '535' });
  assert.equal(trainPath('/tag/0535').kind, 'none');
  assert.deepEqual(trainPath('/tag/stockholm-c-malmo-c'), { kind: 'route', key: 'stockholm-c-malmo-c' });
  assert.equal(trainPath('/tag/sitemap.xml').kind, 'sitemap');
  assert.equal(trainPath('/tag/<script>').kind, 'none');
  assert.equal(routeSlug('Stockholm C', 'Malmö C'), 'stockholm-c-malmo-c');
  assert.equal(routeSlug('Lund C', 'Lund C'), '');
  assert.equal(stationSlug('Malmö C', new Set(['malmo-centralstation'])), 'malmo-centralstation');
  assert.equal(stationSlug('Ingenstans', new Set()), '');
});

test('avgången från första stationen och ankomsten till resten, högst sexton med den sista', () => {
  assert.deepEqual(statStops(JOURNEY.stops), [[0, 'Cst', 'D', '08'], [1, 'Lu', 'A', '12'], [2, 'M', 'A', '12']]);
  const many = Array.from({ length: 40 }, (_, i) => ({ signature: `S${i}`, arrival: part('10:00'), departure: part('10:01') }));
  const picked = statStops(many);
  assert.equal(picked.length, MAX_STAT_STOPS);
  assert.equal(picked[0][0], 0);
  assert.equal(picked.at(-1)[0], 39);
  assert.equal(new Set(picked.map((p) => p[0])).size, MAX_STAT_STOPS);
});

test('tågsidan: omdömet gäller slutstationen, och får synas i sök först vid tio mätningar', () => {
  const page = trainPage(record());
  assert.equal(page.index, true);
  assert.match(page.body, /Högrisk: minst 15 min sent framme 3 av 12 gånger/);
  assert.match(page.body, /12 ankomster till Malmö C sedan 1 december/);
  assert.match(page.body, /href="\/malmo-centralstation">Malmö C/);
  assert.match(page.body, /href="\/\?tag=535&amp;/);
  assert.match(page.body, /Från 60 min försening kan du ha rätt till 25 %/);
  const few = trainPage(record('535', [0, 5, 0, 0, 7]));
  assert.equal(few.index, false);
  assert.match(few.body, /5 ankomster/);
  const none = trainPage(record('535', []));
  assert.equal(none.index, false);
  assert.match(none.body, /Vi mäter det här tåget/);
  assert.match(none.body, /Stationer och tider/);
});

test('sträckan: andelen i tid räknar inställt som inte i tid, och tryggaste tåget först nämnt', () => {
  const trains = [record('541', Array(12).fill(0), '14:20'), record(), record('537', [...Array(10).fill(0), 'x', 'x'], '10:20')];
  const page = routePage('stockholm-c-malmo-c', trains);
  assert.match(page.body, /86 % kommer fram i tid/); // 9 + 10 + 12 av 36
  assert.match(page.body, /Tryggast i mätningen: <a href="\/tag\/541">/);
  assert.ok(page.body.indexOf('/tag/535"><b') < page.body.indexOf('/tag/537"><b'), 'i tidsordning');
  assert.equal(page.index, true);
  assert.equal(routePage('stockholm-c-malmo-c', trains.slice(0, 2)).index, false);
  assert.doesNotMatch(trainPage(record(), trains).body.split('Fler tåg')[1], /\/tag\/535"/);
});

const ann = (day, hhmm, sig, type, more = {}) => ({ AdvertisedTimeAtLocation: `2026-12-${day}T${hhmm}:00.000+01:00`, LocationSignature: sig, ActivityType: type === 'A' ? 'Ankomst' : 'Avgang', ...more });
const order = (list, date = '2026-12-24') => trainJourney(pickRun(list, date), (s) => s, '2026-12-25T10:00').stops.map((s) => `${s.signature} ${(s.arrival || s.departure).scheduled}`);

test('tåg över midnatt: gårdagens slutbit hör inte till kvällens körning (Öresundståg 1165)', () => {
  const evening = (d, n) => [ann(d, '21:48', 'Ck', 'D'), ann(d, '23:20', 'Cr', 'A'), ann(d, '23:25', 'Cr', 'D'), ann(n, '00:19', 'Lu', 'A'), ann(n, '00:21', 'Lu', 'D'), ann(n, '00:33', 'Mc', 'A')];
  const tail = (d) => [ann(d, '00:35', 'Mc', 'D'), ann(d, '00:42', 'Hie', 'A'), ann(d, '00:44', 'Hie', 'D')];
  const want = ['Ck 21:48', 'Cr 23:20', 'Lu 00:19', 'Mc 00:33', 'Hie 00:42'];
  assert.deepEqual(order([...tail('24'), ...evening('24', '25'), ...tail('25'), ...evening('25', '26')]), want);
});

test('en lös rad från ett annat tåg med samma nummer räknas inte (VR 2023)', () => {
  const list = [ann('24', '07:49', 'Cst', 'D'), ann('24', '07:59', 'Flb', 'D'), ann('24', '10:03', 'Sk', 'A'), ann('24', '10:03', 'Sk', 'D'), ann('24', '11:35', 'G', 'A'), ann('24', '15:59', 'Flb', 'D', { Canceled: true })];
  assert.deepEqual(order(list), ['Cst 07:49', 'Flb 07:59', 'Sk 10:03', 'G 11:35']);
});

test('slingan runt Malmö: stationen står två gånger, i rätt ordning (Pågatåg 1405)', () => {
  const list = [ann('24', '06:50', 'Kg', 'D'), ann('24', '07:15', 'Mc', 'A'), ann('24', '07:17', 'Mc', 'D'), ann('24', '07:19', 'Tri', 'A'), ann('24', '07:19', 'Tri', 'D'), ann('24', '07:37', 'Öv', 'A'), ann('24', '07:38', 'Öv', 'D'), ann('24', '07:41', 'Mc', 'A')];
  assert.deepEqual(order(list), ['Kg 06:50', 'Mc 07:15', 'Tri 07:19', 'Öv 07:37', 'Mc 07:41']);
});

test('ett långt uppehåll på vägen, och två dygn i rad, ger ändå en hel körning', () => {
  const run = (d, n) => [ann(d, '20:00', 'Cst', 'D'), ann(d, '23:00', 'Suc', 'A'), ann(d, '23:10', 'Suc', 'D'), ann(n, '02:50', 'Um', 'A')];
  assert.deepEqual(order([...run('24', '25'), ...run('25', '26')]), ['Cst 20:00', 'Suc 23:00', 'Um 02:50']);
  assert.deepEqual(pickRun([], '2026-12-24'), []);
});

test('nattågen till och från Narvik: nästa kvälls tåg är en egen körning (SJ 93 och 94)', () => {
  const south = (d, n) => [ann(d, '15:46', 'Rgn', 'A'), ann(d, '15:51', 'Rgn', 'D'), ann(d, '17:48', 'Kra', 'A'), ann(d, '17:53', 'Kra', 'D'), ann(n, '10:13', 'Cst', 'A')];
  assert.deepEqual(order([...south('24', '25'), ...south('25', '26')]), ['Rgn 15:46', 'Kra 17:48', 'Cst 10:13']);
  const north = (d, n) => [ann(d, '18:12', 'Cst', 'D'), ann(n, '09:08', 'Kra', 'A'), ann(n, '09:13', 'Kra', 'D'), ann(n, '11:40', 'Rgn', 'A'), ann(n, '11:42', 'Rgn', 'D')];
  assert.deepEqual(order([...north('24', '25'), ...north('25', '26')]), ['Cst 18:12', 'Kra 09:08', 'Rgn 11:40']);
});

test('rätt dag: inget tåg när det bara går dagen efter, och dagens korta körning före morgondagens långa', () => {
  const long = [ann('25', '08:00', 'Cst', 'D'), ann('25', '09:00', 'Nr', 'A'), ann('25', '09:02', 'Nr', 'D'), ann('25', '12:00', 'M', 'A')];
  assert.deepEqual(order(long), []);
  assert.deepEqual(order([ann('24', '08:00', 'Cst', 'D'), ann('24', '09:00', 'Nr', 'A'), ...long]), ['Cst 08:00', 'Nr 09:00']);
  // Från Danmark: första svenska stationen efter midnatt, men tågets datum är kvällen före.
  const own = { ScheduledDepartureDateTime: '2026-12-24T00:00:00.000+01:00' };
  assert.deepEqual(order([ann('25', '00:10', 'Hie', 'A', own), ann('25', '00:20', 'Mc', 'A', own)]), ['Hie 00:10', 'Mc 00:20']);
});

test('ett långt stopp på en station är ett besök, och en dubblett ger ingen extra rad', () => {
  const list = [ann('24', '08:00', 'Cst', 'D'), ann('24', '09:00', 'Hpbg', 'A'), ann('24', '09:40', 'Hpbg', 'D', { Canceled: true }), ann('24', '09:40', 'Hpbg', 'D'), ann('24', '10:00', 'Lp', 'A')];
  assert.deepEqual(order(list), ['Cst 08:00', 'Hpbg 09:00', 'Lp 10:00']);
});

const SHELL =
  '<html><head><title>x</title><meta name="description" content="x"/><meta name="robots" content="noindex, follow"/><meta property="og:url" content="x"/><link rel="stylesheet" href="/_next/static/chunks/abc.css"/><link rel="preload" as="script" href="/a.js"/><script src="/a.js" async=""></script><script>localStorage.getItem(\'alltiditid:tema\')</script></head><body><div id="tag-innehall"></div><script>self.__next_f.push([1,"x"])</script></body></html>';

test('mallen fylls, och bara temaskriptet blir kvar', () => {
  const html = fillShell(SHELL, { ...trainPage(record()), title: 'A & "B" $1 | alltid i tid' });
  assert.equal((html.match(/<script/g) || []).length, 1);
  assert.match(html, /alltiditid:tema/);
  assert.doesNotMatch(html, /as="script"/);
  assert.match(html, /<title>A &amp; &quot;B&quot; \$1 \| alltid i tid<\/title>/);
  assert.match(html, /name="robots" content="index, follow"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/alltiditid\.se\/tag\/535"\/>/);
  const missing = fillShell(SHELL, missingPage('train', '1'));
  assert.match(missing, /noindex, follow/);
  assert.doesNotMatch(missing, /canonical/);
  assert.match(fillShell(SHELL, indexPage([])), /Hur sent brukar tåget vara\?/);
});

test('text från källan kan inte bli HTML', () => {
  const evil = trainRecord({ ...JOURNEY, product: '<img src=x>', stops: JOURNEY.stops.map((s) => ({ ...s, name: `<b>${s.name}` })) }, []);
  const { body } = trainPage(evil);
  assert.doesNotMatch(body, /<img|<b>Malmö/);
});

test('mallen i appen har det som fylls i, och adresserna går till funktionen', () => {
  const shell = readFileSync(new URL('../app/tag/page.tsx', import.meta.url), 'utf8');
  assert.match(shell, /<div id="tag-innehall"><\/div>/);
  const routes = JSON.parse(readFileSync(new URL('../public/_routes.json', import.meta.url), 'utf8'));
  assert.ok(routes.include.includes('/tag') && routes.include.includes('/tag/*'));
  assert.match(trainSitemap(['535'], [{ slug: 'a-b' }]), /<loc>https:\/\/alltiditid\.se\/tag\/a-b<\/loc>[\s\S]*\/tag\/535</);
  assert.doesNotMatch(trainSitemap([], []), /<url>/);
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

test('från insamlingen till sidan: numren noteras, sidan räknas och visas', async () => {
  const db = d1();
  const env = {
    HISTORY: db,
    TRAFIKVERKET_API_KEY: 'tv',
    ASSETS: { fetch: async (r) => (new URL(r.url).pathname === '/tag' ? new Response(SHELL) : new Response('<url><loc>https://alltiditid.se/malmo-centralstation</loc></url>')) },
  };
  const at = minuteNow();
  const today = localAt(at, 0).slice(0, 10);
  const realFetch = globalThis.fetch;
  let down = false;
  const journeys = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input.url || input);
    const q = String(init?.body || '');
    if (!url.includes('trafikverket')) return new Response('{}', { status: 404 });
    if (q.includes('TrainStation"')) {
      const st = (LocationSignature, name, point) => ({ LocationSignature, AdvertisedLocationName: name, AdvertisedShortLocationName: name, Geometry: { WGS84: point } });
      return json({ RESPONSE: { RESULT: [{ TrainStation: [st('Cst', 'Stockholm C', 'POINT (18.058 59.330)'), st('M', 'Malmö C', 'POINT (13.000 55.609)')] }] } });
    }
    if (q.includes('limit="10000"')) {
      const start = /GTE name="AdvertisedTimeAtLocation" value="([^"]+)"/.exec(q)[1];
      const ann = (AdvertisedTrainIdent) => ({ AdvertisedTrainIdent, LocationSignature: 'Cst', AdvertisedTimeAtLocation: start, TimeAtLocation: start });
      return json({ RESPONSE: { RESULT: [{ TrainAnnouncement: [ann('535'), ann('2201')] }] } });
    }
    if (down) return new Response('fel', { status: 500 });
    const number = /AdvertisedTrainIdent" value="(\d+)"/.exec(q)?.[1];
    if (!number || number === '999') return json({ RESPONSE: { RESULT: [{ TrainAnnouncement: [] }] } });
    journeys.push(number);
    const product = number === '2201' ? 'SL Pendeltåg' : 'SJ Snabbtåg';
    const ann = (ActivityType, LocationSignature, hhmm) => ({
      ActivityType, LocationSignature, AdvertisedTrainIdent: number, Advertised: true, AdvertisedTimeAtLocation: `${today}T${hhmm}:00.000+01:00`,
      ProductInformation: [{ Code: 'x', Description: product }], InformationOwner: 'SJ',
      FromLocation: [{ LocationName: 'Cst', Priority: 1, Order: 0 }], ToLocation: [{ LocationName: 'M', Priority: 1, Order: 0 }],
    });
    return json({ RESPONSE: { RESULT: [{ TrainAnnouncement: [ann('Avgang', 'Cst', '08:20'), ann('Ankomst', 'M', '12:35')] }] } });
  };
  const waitUntil = () => {};
  const api = async (action) => (await onRequest({ request: new Request(`https://alltiditid.se/api/trafik?action=${action}`), env, waitUntil })).json();
  const open = (path) => handleTrainPages({ request: new Request(`https://alltiditid.se${path}`), env, waitUntil });
  try {
    assert.equal((await api('tagsidor')).left, 0, 'inget att räkna innan insamlingen börjat');
    await api('tagstatistik');
    assert.deepEqual(db.raw.prepare('SELECT number, built FROM train_pages ORDER BY number').all().map((r) => ({ ...r })), [{ number: '2201', built: '' }, { number: '535', built: '' }]);

    const ins = db.raw.prepare('INSERT OR REPLACE INTO train_hours VALUES (?, ?, ?, ?, ?)');
    for (let i = 1; i <= 12; i++) {
      const d = localAt(at, -i * 1440).slice(0, 10);
      // 1535 och 5350 får inte förväxlas med 535.
      ins.run('M', 'A', '12', d, `1535 30 99;535 35 6;5350 36 99`);
    }
    down = true;
    assert.ok((await api('tagsidor')).error, 'Trafikverket nere: försök igen, inget sparas');
    assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM train_pages WHERE built <> ''").get().n, 0);
    down = false;
    assert.deepEqual(await api('tagsidor'), { built: 2, left: 0 });
    assert.equal((await api('tagsidor')).built, 0, 'färska sidor räknas inte om');
    const rows = Object.fromEntries(db.raw.prepare('SELECT number, ok, route FROM train_pages').all().map((r) => [r.number, r]));
    assert.equal(rows['535'].ok, 1);
    assert.equal(rows['535'].route, 'stockholm-c-malmo-c');
    assert.equal(rows['2201'].ok, 0, 'pendeltåg får ingen sida i sök');

    const asked = journeys.length;
    const res = await open('/tag/535');
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.equal(journeys.length, asked, 'den sparade sidan används');
    assert.match(html, /Nästan alltid cirka 6 min sent framme/);
    assert.match(html, /content="index, follow"/);
    assert.match(html, /href="\/malmo-centralstation"/);

    assert.equal((await open('/tag/999')).status, 404);
    assert.equal((await open('/tag/ingen-stracka')).status, 404);
    assert.equal((await open('/tag/stockholm-c-malmo-c')).status, 200);
    const jump = await open('/tag?nr=%200535');
    assert.equal(jump.status, 302);
    assert.equal(jump.headers.get('Location'), '/tag/535');
    const map = await (await open('/tag/sitemap.xml')).text();
    assert.match(map, /\/tag\/535</);
    assert.doesNotMatch(map, /2201/);
    down = true;
    const later = await open('/tag/777');
    assert.equal(later.status, 503);
    assert.equal(later.headers.get('Cache-Control'), 'no-store');
  } finally {
    globalThis.fetch = realFetch;
  }
});
