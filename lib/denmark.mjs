/**
 * Danmark: hela landets tidtabeller (tåg, S-tog, Metro, letbane, buss och färjor) ur
 * Rejseplanens öppna GTFS (Rejsekort & Rejseplan A/S, licens CC BY 4.0, får användas
 * kommersiellt; deras API kostar och används inte). Ingen nyckel, inga anrop: filen hämtas när
 * sajten byggs (scripts/build-denmark.mjs) och delas upp i små filer under public/danmark/, som
 * servern läser via ASSETS, som adressfilerna.
 *
 * Det är tidtabellen, inte realtid (Rejseplanens realtid, SIRI-ET, kräver konto hos
 * Dataudveksleren). Danmark har samma klocka som Sverige, så tiderna visas som de är.
 *
 * Filerna:
 *   danmark/meta.json          { start: '2026-12-14', days: 87, built, feed }
 *   danmark/sok/<2 tecken>.json [[id, namn, svenskt namn, lägen, vikt], ...]
 *   danmark/t/<000-511>.json    { start, days, l: [[läge, linje, bolag, tågnr]], s: [namn],
 *                                 v: [dagar som hex], p: { id: { n: namn, r: [[minut, linje,
 *                                 mot, från, dagar, 1=avgång|2=ankomst|3=båda]] } } }
 *
 * Rena funktioner, testade i test/denmark.test.mjs.
 */
import { foldName, nordicRow, tidyRows } from './nordicRow.mjs';

export const DK_PREFIX = 'dk:';
export const DK_SHARDS = 512;
export const DK_CREDIT = 'Källa: Rejseplanen (Rejsekort & Rejseplan A/S), licens CC BY 4.0';
export const DK_GTFS_URL = 'https://www.rejseplanen.info/labs/GTFS.zip';

/** GTFS route_type → [appens läge, ord på tavlan]. 715 är Midttrafiks och NT:s beställningsbussar. */
export const DK_MODES = {
  0: ['tram', 'Spårvagn'],
  1: ['subway', 'Metro'],
  2: ['train', 'Tåg'],
  3: ['bus', 'Buss'],
  4: ['ferry', 'Färja'],
  109: ['commuter', 'S-tog'],
  700: ['bus', 'Buss'],
  715: ['bus', 'Buss'],
};

/** Lägena som bitar i sökindexet, i den ordning de visas. */
const MODE_BITS = [
  ['train', 'Tåg'],
  ['commuter', 'S-tog'],
  ['subway', 'Metro'],
  ['tram', 'Spårvagn'],
  ['bus', 'Buss'],
  ['ferry', 'Färja'],
];
export const modeBit = (mode) => 1 << Math.max(0, MODE_BITS.findIndex(([m]) => m === mode));
export const modesOf = (mask) => MODE_BITS.filter((_, i) => mask & (1 << i)).map(([, word]) => word);

/** Svenska namn på danska orter, för sökningen ("Köpenhamn" hittar København H). */
export const DK_SWEDISH = [
  ['Københavns Lufthavn', 'Köpenhamns flygplats'],
  ['CPH Lufthavn', 'Köpenhamns flygplats'],
  ['København', 'Köpenhamn'],
  ['Aarhus', 'Århus'],
  ['Aalborg', 'Ålborg'],
  ['Aabenraa', 'Åbenrå'],
  ['Sjælland', 'Själland'],
  ['Fyn', 'Fyn'],
];

/** Det svenska namnet, eller '' om det inte finns något. */
export function swedishName(name) {
  const n = String(name || '');
  for (const [dk, sv] of DK_SWEDISH) {
    // Bara i början av namnet: "Hedelandsvej (Københavnsvej)" ska inte bli "Köpenhamnsvej".
    if (n.startsWith(dk) && dk !== sv) return sv + n.slice(dk.length);
  }
  return '';
}

/**
 * Hållplatser i Sverige och längre bort som finns i den danska filen: tågstationer med ett
 * UIC-nummer från ett annat land (74 Sverige, 80 Tyskland …). De svenska har appen redan, med
 * realtid, och en utländsk station skulle bara visa tågen till Danmark.
 */
export function foreignStop(stopId) {
  const id = String(stopId || '');
  if (!id.startsWith('00000')) return false;
  const country = id.slice(5, 7);
  return /^[1-9]\d$/.test(country) && country !== '86';
}

/** Namnet utan "(Metro)", "(togbus)" och liknande, så att de slås ihop med stationen. */
export function baseStopName(name) {
  return String(name || '')
    .replace(/\s*\((metro|togbus|bus|letbane|s-tog|tog|færge|faerge)\)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Ord som inte ska styra sökningen ("St." finns i nästan varje stationsnamn). */
const STOP_WORDS = new Set(['st', 'v', 'ved', 'og', 'i', 'pa', 'kom', 'kommune', 'nr', 'gl', 'ny']);

/** Orden i ett namn, utan accenter och skiljetecken. */
export function nameWords(name) {
  return foldName(name)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Sökfilerna ett namn ska ligga i: de två första tecknen i varje ord som betyder något. */
export function searchKeys(...names) {
  const keys = new Set();
  for (const n of names) {
    for (const w of nameWords(n)) {
      if (w.length >= 2 && !STOP_WORDS.has(w)) keys.add(w.slice(0, 2));
    }
  }
  return [...keys];
}

/** Sökfilen för en sökning: de två första tecknen i det första ord som betyder något. */
export function queryKey(q) {
  const w = nameWords(q).find((x) => x.length >= 2 && !STOP_WORDS.has(x));
  return w ? w.slice(0, 2) : '';
}

/** Vilken tidtabellsfil en plats ligger i (FNV-1a, samma i bygget och på servern). */
export function shardOf(id) {
  let h = 0x811c9dc5;
  const s = String(id);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return String(h % DK_SHARDS).padStart(3, '0');
}

/** "dk:000008600626" → "000008600626", annars ''. */
export function danishStopId(stopId) {
  const id = String(stopId || '').slice(DK_PREFIX.length);
  return /^[0-9A-Za-z_-]{1,24}$/.test(id) ? id : '';
}

/**
 * Sökträffar ur en sökfil. Varje ord i sökningen ska vara början på ett ord i namnet (danska
 * eller svenska). Hela namnet först, sedan de med mest trafik (vikten).
 */
export function danishHits(entries, q, limit = 3) {
  const words = nameWords(q).filter((w) => !STOP_WORDS.has(w) || nameWords(q).length === 1);
  const whole = foldName(q);
  if (whole.length < 3 || !words.length) return [];
  const scored = [];
  for (const e of Array.isArray(entries) ? entries : []) {
    const [id, name, sv, mask, weight] = e;
    let best = -1;
    for (const n of [name, sv].filter(Boolean)) {
      const nw = nameWords(n);
      if (!words.every((w) => nw.some((x) => x.startsWith(w)))) continue;
      const f = foldName(n);
      // Hela namnet, sedan hela ord ("Rønne" → Rønne Havn före Rønnebærvej), sedan början.
      const score = f === whole ? 4 : f.startsWith(whole) && !/[a-z0-9]/.test(f.charAt(whole.length)) ? 3 : f.startsWith(whole) ? 2 : 1;
      if (score > best) best = score;
    }
    if (best >= 0) scored.push({ best, weight: Number(weight) || 0, e });
  }
  return scored
    .sort((a, b) => b.best - a.best || b.weight - a.weight || a.e[1].length - b.e[1].length)
    .slice(0, limit)
    .map(({ e }) => {
      const modes = modesOf(Number(e[3]) || 0);
      return {
        id: `${DK_PREFIX}${e[0]}`,
        name: e[2] ? `${e[2]} (${e[1]})` : e[1],
        place: 'Danmark',
        ...(modes.length ? { modes } : {}),
      };
    });
}

/** Dagar mellan två datum 'YYYY-MM-DD'. */
function dayDiff(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

/** Datum + n dagar. */
function addDays(date, n) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

/** Går turen dag `i` (räknat från filens första dag)? Dagarna är hex, bit i = dag i. */
export function runsOn(hex, i) {
  if (i < 0) return false;
  const nib = parseInt(String(hex || '').charAt(i >> 2) || '0', 16);
  return Boolean(nib & (1 << (i & 3)));
}

/** Dagarna som hex ur en lista med dagnummer (för bygget och testerna). */
export function daysHex(days, count) {
  const nibs = new Array(Math.ceil(count / 4)).fill(0);
  for (const d of days) if (d >= 0 && d < count) nibs[d >> 2] |= 1 << (d & 3);
  return nibs.map((n) => n.toString(16)).join('');
}

/** 'YYYY-MM-DD' + minuter efter midnatt (kan vara över 24 timmar) → 'YYYY-MM-DDTHH:MM'. */
function clockAt(date, minutes) {
  const day = addDays(date, Math.floor(minutes / 1440));
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${day}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * Tavlan för en plats ur dess tidtabellsfil. `nowLocal` är 'YYYY-MM-DDTHH:MM' (svensk tid, som
 * är dansk tid). Turer från i går som går efter midnatt räknas med.
 * @returns {{ departures: object[], outOfRange: boolean, name: string }}
 */
export function danishBoard(shard, placeId, direction, nowLocal, max = 40) {
  const place = shard?.p?.[placeId];
  if (!place || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(nowLocal))) return { departures: [], outOfRange: false, name: '' };
  const arrivals = direction === 'arrivals';
  const want = arrivals ? 2 : 1;
  const today = nowLocal.slice(0, 10);
  const todayIdx = dayDiff(shard.start, today);
  const outOfRange = todayIdx < 0 || todayIdx >= Number(shard.days || 0);
  const nowMs = Date.parse(`${nowLocal}:00Z`);
  const horizon = nowMs + 20 * 3600000;
  const out = [];
  for (let back = -1; back <= 1; back++) {
    const idx = todayIdx + back;
    if (idx < 0 || idx >= Number(shard.days || 0)) continue;
    const date = addDays(today, back);
    for (const r of place.r || []) {
      const [minutes, li, toI, fromI, vi, flags] = r;
      if (!(flags & want) || !runsOn(shard.v[vi], idx)) continue;
      const at = clockAt(date, minutes);
      const ms = Date.parse(`${at}:00Z`);
      if (ms < nowMs - 2 * 60000 || ms > horizon) continue;
      const [mode, label, operator, trainNumber] = shard.l[li] || [];
      const row = nordicRow(
        {
          id: `dk-${placeId}-${at}-${li}-${toI}`,
          line: label || 'Linje',
          operator: operator || '',
          destination: shard.s[arrivals ? fromI : toI] || '',
          planned: at,
          realtime: false,
          mode: mode || 'bus',
          ...(trainNumber ? { trainNumber } : {}),
        },
        direction,
        (x) => x
      );
      if (row) out.push(row);
    }
  }
  return { departures: tidyRows(out, nowLocal, max), outOfRange, name: place.n || '' };
}
