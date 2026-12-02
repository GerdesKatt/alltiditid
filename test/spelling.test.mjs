// Slarvig stavning i sökfälten ("skriver som en kråka"): rättas mot Sveriges gatunamn och orter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correctName, correctQuery, expandAbbreviations, nameShard, prepareNames, shardsFor, skeleton } from '../lib/spelling.mjs';
import { placeScore } from '../lib/places.mjs';
import { onRequest } from '../functions/api/trafik.js';

const NAMES = [
  'Hjälmsjövägen', 'Hjälmarvägen', 'Hjälmsätersvägen', 'Hjalmar Brantingsgatan', 'Hjortvägen',
  'Storgatan', 'Stora Nygatan', 'Strömgatan', 'Sveavägen', 'Södermalmstorg', 'Drottninggatan',
  'Hägerstensvägen', 'Hägersten', 'Älvsjö', 'Fruängen', 'Blåklintsvägen', 'Kungsgatan', 'Götgatan',
  'Gullmarsplan', 'Sankt Eriksgatan', 'Valhallavägen', 'Liljeholmen', 'Brunnsparken',
];
const prepared = prepareNames(NAMES);
const fix = (q) => correctQuery(q, (w) => correctName(w, prepared));

test('Nils riktiga felstavning: "Hjämlsjvgn" blir Hjälmsjövägen', () => {
  assert.equal(fix('Hjämlsjvgn').text, 'Hjälmsjövägen');
  assert.equal(fix('hjämlsjvgn 4 älvsjö').text, 'Hjälmsjövägen 4 älvsjö');
});

test('bokstäver i fel ordning, saknade vokaler och prickar', () => {
  const cases = {
    strogatan: 'Storgatan', // två bokstäver bytta
    drotninggatan: 'Drottninggatan', // en bokstav saknas
    hgrstnsvgn: 'Hägerstensvägen', // inga vokaler alls
    valhalavgn: 'Valhallavägen',
    frungen: 'Fruängen', // ä saknas
    liljholmn: 'Liljeholmen',
    brunsparkn: 'Brunnsparken',
    gulmarsplan: 'Gullmarsplan',
    gtgatan: 'Götgatan',
    'hjalmsjo vagen': 'Hjälmsjövägen', // isärskrivet
  };
  for (const [typed, want] of Object.entries(cases)) assert.equal(fix(typed)?.text, want, typed);
});

test('förkortningar: vgn, v, g och trg', () => {
  assert.equal(expandAbbreviations('Hjälmsjö v.'), 'Hjälmsjövägen');
  assert.equal(expandAbbreviations('sveavgn'), 'sveavägen');
  assert.equal(expandAbbreviations('Götg'), 'Götg', 'ensamt ord utan nummer lämnas');
  assert.equal(fix('storg 12').text, 'Storgatan 12');
  assert.equal(fix('kungsg 2 stockholm').text, 'Kungsgatan 2 stockholm');
  assert.equal(fix('sodermalmstrg').text, 'Södermalmstorg');
  assert.equal(fix('blaklintsv 4a').text, 'Blåklintsvägen 4a');
});

test('rätt stavat ändras inte, och gissar inte vilt', () => {
  assert.equal(fix('Storgatan 5'), null);
  assert.equal(fix('alvsjo'), null, 'bara prickarna fattas: geokodaren klarar det själv');
  assert.equal(fix('xqzvbnm'), null);
  assert.equal(fix('ica'), null, 'för kort för att rätta');
  assert.deepEqual(correctName('hjamlarvagen', prepared)[0].name, 'Hjälmarvägen');
});

test('skelett och filer', () => {
  assert.equal(skeleton('hjalmsjovagen'), 'hjlmsjvgn');
  assert.equal(nameShard('Hjälmsjövägen'), 'hj');
  assert.equal(nameShard('Älvsjö'), 'al');
  assert.deepEqual(shardsFor('jhalmsjovagen'), ['jh', 'hj'], 'två första bokstäverna bytta');
});

test('placeScore förstår saknade vokaler och förkortningar', () => {
  assert.ok(placeScore('hgrstnsvagen', 'Hägerstensvägen') >= 0.7);
  assert.ok(placeScore('storg 12', 'Storgatan 12') >= 0.7);
  assert.equal(placeScore('storg 12', 'Storgatan 21'), 0, 'husnumret måste fortfarande stämma');
});

// Servern: geokodaren (Photon) hittar bara rätt stavning, appen rättar först.
const HJ = { lat: 59.3, lon: 18.0 };
function assets() {
  return {
    fetch: async (req) => {
      const m = /\/gatunamn\/([a-z]+)\.json$/.exec(new URL(req.url).pathname);
      const list = m ? NAMES.filter((n) => nameShard(n) === m[1]) : [];
      return list.length ? new Response(JSON.stringify(list)) : new Response('Not found', { status: 404 });
    },
  };
}
function photonOnlyExact(urls) {
  globalThis.fetch = async (url) => {
    const u = decodeURIComponent(String(url));
    urls.push(u);
    if (u.includes('photon') && /q=Hjälmsjövägen/.test(u)) {
      return new Response(JSON.stringify({ features: [{ geometry: { coordinates: [HJ.lon, HJ.lat] }, properties: { countrycode: 'SE', osm_key: 'highway', osm_value: 'residential', name: 'Hjälmsjövägen', city: 'Stockholm' } }] }));
    }
    if (u.includes('photon')) return new Response(JSON.stringify({ features: [] }));
    if (u.includes('/location.name?')) return new Response(JSON.stringify({ stopLocationOrCoordLocation: [] }));
    if (u.includes('/trip?')) return new Response(JSON.stringify({ Trip: [] }));
    return new Response('{}', { status: 404 });
  };
}

test('action=places: "Hjämlsjvgn" ger Hjälmsjövägen', async () => {
  const urls = [];
  photonOnlyExact(urls);
  const res = await onRequest({
    request: new Request(`https://alltiditid.se/api/trafik?action=places&q=${encodeURIComponent('Hjämlsjvgn')}`),
    env: { ASSETS: assets() },
    waitUntil() {},
  });
  const body = await res.json();
  assert.equal(body.places[0].name, 'Hjälmsjövägen');
  assert.equal(body.corrected, 'Hjälmsjövägen');
  assert.ok(body.places[0].score >= 0.7);
});

test('action=plan: "Hjämlsjvgn" blir målet Hjälmsjövägen', async () => {
  const urls = [];
  photonOnlyExact(urls);
  const res = await onRequest({
    request: new Request('https://alltiditid.se/api/trafik?action=plan', { method: 'POST', body: JSON.stringify({ to: 'Hjämlsjvgn', fromId: '740021705' }) }),
    env: { TRAFIKLAB_RESROBOT_KEY: 'rr', ASSETS: assets() },
    waitUntil() {},
  });
  await res.json();
  const trip = urls.find((u) => u.includes('/trip?'));
  assert.ok(trip, 'en resa söktes');
  assert.ok(trip.includes(`destCoordLat=${HJ.lat}`), trip);
});

test('action=search (Varifrån vill du åka?): "frungen" hittar Fruängen', async () => {
  const asked = [];
  globalThis.fetch = async (url) => {
    const u = decodeURIComponent(String(url));
    asked.push(u);
    if (u.includes('/stops/name/Fruängen')) {
      return new Response(JSON.stringify({ stop_groups: [{ id: '740021705', name: 'Fruängen', average_daily_stop_times: 900, transport_modes: ['METRO'], stops: [] }] }));
    }
    return new Response(JSON.stringify({ stop_groups: [] }));
  };
  const res = await onRequest({
    request: new Request('https://alltiditid.se/api/trafik?action=search&q=frungen'),
    env: { TRAFIKLAB_REALTIME_API_KEY: 'rt', ASSETS: assets() },
    waitUntil() {},
  });
  const body = await res.json();
  assert.equal(body.stops[0].name, 'Fruängen');
  assert.equal(body.corrected, 'Fruängen');
});

test('riktiga namnlistan (public/gatunamn): Nils felstavningar och tvetydiga fall', async () => {
  const fs = await import('node:fs');
  const { correctionTarget, vowelShardsFor } = await import('../lib/spelling.mjs');
  const dir = new URL('../public/gatunamn/', import.meta.url);
  if (!fs.existsSync(dir)) return;
  const load = (k) => {
    const f = new URL(`${k}.json`, dir);
    return fs.existsSync(f) ? prepareNames(JSON.parse(fs.readFileSync(f, 'utf8'))) : [];
  };
  const real = (q) => {
    const t = correctionTarget(q);
    let list = t ? shardsFor(t.word).flatMap(load) : [];
    if (t && !correctName(t.word, list, 1).length) list = list.concat(vowelShardsFor(t.word).flatMap(load));
    return correctQuery(q, (w) => correctName(w, list));
  };
  const cases = {
    Hjämlsjvgn: 'Hjälmsjövägen',
    'hjämlsjvgn 4 älvsjö': 'Hjälmsjövägen 4 älvsjö',
    jhälmsjövägen: 'Hjälmsjövägen',
    hgrstnsvgn: 'Hägerstensvägen',
    'blaklintsv 4a': 'Blåklintsvägen 4a',
    slusen: 'Slussen',
    'sankt eriksg': 'Sankt Eriksgatan',
    'strandvgn 7': 'Strandvägen 7',
    valhalavgn: 'Valhallavägen',
  };
  for (const [typed, want] of Object.entries(cases)) assert.equal(real(typed)?.text, want, typed);
  assert.equal(real('Storgatan 5'), null);
  assert.equal(real('gtgatan')?.unclear, true, 'Getgatan eller Götgatan: appen frågar');
});

test('norska och danska former blir svenska', async () => {
  const { swedishForms } = await import('../lib/spelling.mjs');
  assert.equal(swedishForms('sundbyberg sentrum'), 'sundbyberg centrum');
  assert.equal(swedishForms('Oslo Sentralstasjon'), 'Oslo Centralstation');
  assert.equal(swedishForms('Lund stasjon'), 'Lund station');
  assert.equal(swedishForms('Sentvägen'), 'Sentvägen');
});

test('ortnamn utan prickar får tillbaka å, ä och ö', async () => {
  const { restoreDiacritics } = await import('../lib/spelling.mjs');
  const list = ['Malmö', 'Göteborg', 'Malmön', 'Solna', 'Sölna', 'Åsa', 'Asa'];
  const names = () => list;
  assert.equal(restoreDiacritics('malmo', names), 'Malmö');
  assert.equal(restoreDiacritics('goteborg station', names), 'Göteborg station');
  assert.equal(restoreDiacritics('malmön', names), 'malmön');
  assert.equal(restoreDiacritics('solna', names), 'solna');
  assert.equal(restoreDiacritics('Lund station', names), 'Lund station');
});
