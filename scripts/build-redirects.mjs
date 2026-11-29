// Skriver public/_redirects: korta stationsadresser som /stockholm-c och /malmo-central
// skickas med 301 till hållplatssidan (/stockholm-centralstation). Utan filen svarade
// Cloudflare 404 först och appen hoppade rätt efteråt, vilket sökmotorer läser som "finns inte".
// Samma regel som components/NotFoundHelp.tsx. Dessutom /arlanda → /flyg/arlanda. Körs efter scripts/fetch-stops.mjs.
import { readFile, writeFile } from 'node:fs/promises';

const STOPS = new URL('../data/stops.json', import.meta.url);
const OUT = new URL('../public/_redirects', import.meta.url);
// Cloudflare Pages tar högst 2 000 statiska regler.
const MAX_RULES = 2000;

const stops = JSON.parse(await readFile(STOPS, 'utf8'));
const slugs = new Set(stops.map((s) => s.slug));
const rules = [];
for (const s of stops) {
  if (!/-centralstation$/.test(s.slug)) continue;
  for (const end of ['c', 'central', 'cst']) {
    const alias = s.slug.replace(/-centralstation$/, `-${end}`);
    if (!slugs.has(alias)) rules.push(`/${alias} /${s.slug} 301`);
  }
}
// Flygplatsnamn som folk skriver direkt (/arlanda) går till flygsidan. Bara namn som
// inte också är en ort eller hållplats, så /umea och /visby lämnas orörda.
const AIRPORT_ALIASES = {
  arlanda: 'arlanda',
  'arlanda-flygplats': 'arlanda',
  landvetter: 'landvetter',
  'landvetter-flygplats': 'landvetter',
  'bromma-flygplats': 'bromma',
  'bromma-stockholm-airport': 'bromma',
  sturup: 'malmo-airport',
  'malmo-airport': 'malmo-airport',
  gardermoen: 'oslo-gardermoen',
};
for (const [alias, airport] of Object.entries(AIRPORT_ALIASES)) {
  if (!slugs.has(alias)) rules.push(`/${alias} /flyg/${airport} 301`);
}
const kept = rules.slice(0, MAX_RULES);
await writeFile(OUT, `${kept.join('\n')}\n`);
console.log(`_redirects: ${kept.length} regler`);
