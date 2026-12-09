// Hämtar Sveriges hållplatser från Trafiklab och skriver data/stops.json, som
// hållplatssidorna (/gullmarsplan) och sitemapen byggs från. Körs före `next build`.
//
// Nyckeln (TRAFIKLAB_REALTIME_API_KEY) finns bara i Cloudflare. Saknas den (lokalt) används
// data/stops.fallback.json. Finns nyckeln men Trafiklab inte svarar stoppas bygget.
//
// Användning: node scripts/fetch-stops.mjs [antal]   (standard 500)

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { buildStopList } from '../lib/stopList.mjs';

const OUT = new URL('../data/stops.json', import.meta.url);
const FALLBACK = new URL('../data/stops.fallback.json', import.meta.url);
// Hållplatser som redan har en sida som Google känner till. De behålls i varje bygge, så
// att sidorna inte svarar 404 när en hållplats glider ner under de 500 största.
// Lägg till nya id:n här när listan har vuxit (skriv ut dem med KEEP_REPORT=1).
const KEEP = new URL('../data/stops.keep.json', import.meta.url);
// Samma lista för appen i webbläsaren (stationsbladet och adresser som /slussen-t-bana).
const PUBLIC_OUT = new URL('../public/stops.json', import.meta.url);
const LIMIT = Number(process.argv[2]) || 500;
const key = process.env.TRAFIKLAB_REALTIME_API_KEY;

async function fromTrafiklab() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`https://realtime-api.trafiklab.se/v1/stops/list?key=${encodeURIComponent(key)}`, {
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const data = await res.json();
    const keep = JSON.parse(await readFile(KEEP, 'utf8'));
    const list = buildStopList(Array.isArray(data.stop_groups) ? data.stop_groups : [], LIMIT, keep);
    const added = list.filter((s) => !keep.includes(s.id)).map((s) => s.id);
    if (added.length) console.log(`fetch-stops: ${added.length} nya hållplatser som inte finns i stops.keep.json${process.env.KEEP_REPORT ? `: ${added.join(',')}` : ''}`);
    return list;
  } finally {
    clearTimeout(timer);
  }
}

let stops = null;
if (key) {
  // Tre försök. Svarar Trafiklab ändå inte stoppas bygget: med reservlistan (13 hållplatser)
  // skulle de andra ~490 hållplatssidorna i sitemapen svara 404 tills nästa bygge, och
  // Google tappar dem. Ett stoppat bygge låter den förra versionen ligga kvar.
  for (let attempt = 1; attempt <= 3 && !stops; attempt++) {
    try {
      const list = await fromTrafiklab();
      if (list.length === 0) throw new Error('tom lista');
      stops = list;
      console.log(`fetch-stops: ${stops.length} hållplatser från Trafiklab`);
    } catch (err) {
      console.warn(`fetch-stops: Trafiklab svarade inte (${err.message}), försök ${attempt} av 3`);
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 5_000));
    }
  }
  if (!stops) {
    console.error('fetch-stops: ingen hållplatslista från Trafiklab, bygget stoppas så att den förra versionen ligger kvar');
    process.exit(1);
  }
} else {
  console.warn('fetch-stops: ingen TRAFIKLAB_REALTIME_API_KEY, använder reservlistan');
}

if (!stops || stops.length === 0) {
  stops = JSON.parse(await readFile(FALLBACK, 'utf8'));
}

await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(OUT, `${JSON.stringify(stops)}\n`);
await writeFile(PUBLIC_OUT, `${JSON.stringify(stops)}\n`);
