// Skriver public/flygplatser.json: läget för varje flygplats med linjetrafik, så att flygkortet kan räkna
// ut avståndet (det avgör beloppet i EU-förordning 261/2004). Körs för hand, sällan:
//   node scripts/build-airports.mjs
// Källa: OurAirports (public domain), https://github.com/davidmegginson/ourairports-data
import { writeFile } from 'node:fs/promises';

const SOURCE = 'https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv';
// EU, EES och Schweiz, där förordningen gäller. Frankrikes utomeuropeiska departement räknas till EU.
const INSIDE = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE NO IS LI CH GP MQ GF RE YT'.split(' '));
// Svalbard står utanför EES men har landskoden NO i källan.
const OUTSIDE = new Set(['LYR']);

function cells(line) {
  const out = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(cell);
      cell = '';
    } else cell += c;
  }
  out.push(cell);
  return out;
}

const res = await fetch(SOURCE);
if (!res.ok) throw new Error(`OurAirports svarade ${res.status}`);
const [head, ...lines] = (await res.text()).trim().split('\n');
const col = Object.fromEntries(cells(head).map((name, i) => [name, i]));
const rows = [];
for (const line of lines) {
  const c = cells(line);
  const iata = c[col.iata_code];
  if (!/^[A-Z]{3}$/.test(iata) || c[col.scheduled_service] !== 'yes') continue;
  const lat = Number(c[col.latitude_deg]);
  const lon = Number(c[col.longitude_deg]);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
  rows.push([iata, [Number(lat.toFixed(2)), Number(lon.toFixed(2)), INSIDE.has(c[col.iso_country]) && !OUTSIDE.has(iata) ? 1 : 0]]);
}
rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
if (rows.length < 3000) throw new Error(`Bara ${rows.length} flygplatser, något är fel med källan.`);
await writeFile(new URL('../public/flygplatser.json', import.meta.url), JSON.stringify(Object.fromEntries(rows)));
console.log(`flygplatser.json: ${rows.length} flygplatser`);
