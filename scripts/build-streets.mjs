// Bygger listan med Sveriges gatunamn, orter och hållplatsnamn från OpenStreetMap
// (Overpass, gratis, ODbL), så att sökningen kan rätta felstavningar: "Hjämlsjvgn" → Hjälmsjövägen.
// Geokodarna (Photon, ResRobot) kräver nästan rätt stavning, så appen rättar själv först.
//
//   npm run gatunamn              hämtar från Overpass, ett län i taget
//   npm run gatunamn -- namn.txt  en egen lista, ett namn per rad (t.ex. från Lantmäteriets adresser)
//   npm run gatunamn -- se.opl    OpenStreetMap-utdrag från osmium (så gör GitHub-körningen)
//
// Skriver public/gatunamn/<två första bokstäverna>.json: en sorterad lista med namn.
// Körs av .github/workflows/gatunamn.yml (GitHub har fri väg ut till Overpass), som lägger
// filerna som en nedladdning; de läggs sedan in i repot med en vanlig PR.

import { createReadStream, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { nameShard } from '../lib/spelling.mjs';

const OUT = join(process.cwd(), 'public', 'gatunamn');
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
// Sveriges 21 län.
const COUNTIES = ['AB', 'AC', 'BD', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'M', 'N', 'O', 'S', 'T', 'U', 'W', 'X', 'Y', 'Z'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function query(county) {
  return `[out:csv(name;false)][timeout:600][maxsize:1073741824];
area["ISO3166-2"="SE-${county}"]->.a;
(
  way[highway][name](area.a);
  node[place~"^(city|town|village|hamlet|suburb|quarter|neighbourhood|isolated_dwelling|locality)$"][name](area.a);
  node[public_transport][name](area.a);
  node[highway=bus_stop][name](area.a);
  node[railway~"^(station|halt|tram_stop)$"][name](area.a);
);
out tags;`;
}

async function fetchCounty(county) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const url = SERVERS[attempt % SERVERS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'alltiditid.se (gatunamn, en gång i månaden)' },
        body: `data=${encodeURIComponent(query(county))}`,
      });
      const text = await res.text();
      if (!res.ok || /runtime error|rate_limited/i.test(text.slice(0, 2000))) throw new Error(`${res.status} ${text.slice(0, 200)}`);
      const names = text.split('\n').map((s) => s.trim()).filter(Boolean);
      if (names.length < 50) throw new Error(`för få namn (${names.length})`);
      return names;
    } catch (err) {
      console.error(`SE-${county} försök ${attempt + 1} (${url}): ${err.message}`);
      await sleep(20000 * (attempt + 1));
    }
  }
  throw new Error(`SE-${county} gick inte att hämta`);
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// Bara namn som går att skriva i en sökruta: bokstäver, siffror, mellanslag och lite skiljetecken.
const usable = (s) => s.length >= 3 && s.length <= 50 && /\p{L}{3}/u.test(s) && !/[;|<>{}[\]@#$%=_]/.test(s);

// OPL från osmium (osmium cat -f opl): taggarna står i fältet som börjar med T, som
// "Tname=Hjälmsjövägen,highway=residential". Specialtecken skrivs %hex%.
const unOpl = (s) => s.replace(/%([0-9a-fA-F]+)%/g, (_, h) => String.fromCodePoint(parseInt(h, 16)));
/** Namnen i en OPL-fil, rad för rad (filen för hela Sverige är för stor att läsa på en gång). */
async function* oplNames(path) {
  const lines = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity });
  for await (const line of lines) {
    const t = line.split(' ').find((f) => f.startsWith('T'));
    if (!t) continue;
    for (const kv of t.slice(1).split(',')) {
      if (kv.startsWith('name=')) yield unOpl(kv.slice(5));
    }
  }
}

const names = new Set();
const file = process.argv[2];
if (file && file.endsWith('.opl')) {
  for await (const n of oplNames(file)) {
    const s = clean(n);
    if (usable(s)) names.add(s);
  }
} else if (file) {
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const s = clean(line);
    if (usable(s)) names.add(s);
  }
} else {
  for (const c of COUNTIES) {
    const list = await fetchCounty(c);
    let added = 0;
    for (const n of list) {
      const s = clean(n);
      if (usable(s) && !names.has(s)) {
        names.add(s);
        added += 1;
      }
    }
    console.log(`SE-${c}: ${list.length} rader, ${added} nya namn (totalt ${names.size})`);
    await sleep(5000);
  }
}

const shards = new Map();
for (const n of names) {
  const key = nameShard(n);
  if (!key) continue;
  if (!shards.has(key)) shards.set(key, []);
  shards.get(key).push(n);
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const [key, list] of [...shards].sort()) {
  list.sort((a, b) => a.localeCompare(b, 'sv'));
  const json = JSON.stringify(list);
  bytes += json.length;
  writeFileSync(join(OUT, `${key}.json`), json);
}
console.log(`${names.size} namn i ${readdirSync(OUT).length} filer, ${(bytes / 1e6).toFixed(1)} MB`);
