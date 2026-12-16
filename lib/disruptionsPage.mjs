/**
 * Sidan Störningar (/storningar): all störningsinfo på ett ställe, för hela landet.
 * Källor, alla gratis: Trafikverket OperativeEvent (järnväg, CC0), SL Deviations (ingen nyckel),
 * Västtrafik Traffic Situations (samma nyckel som tavlan) och SMHI:s vädervarningar.
 * Rena funktioner, testade i test/disruptionspage.test.mjs.
 */

import { stockholmDay, stockholmMinute } from './sweTime.mjs';

/** Så långt fram visas planerade störningar (banarbeten, avstängda stationer). */
export const PLANNED_DAYS = 7;
const DAY_MS = 86_400_000;
/** Börjar en störning inom så lång tid räknas den som "nu". */
const NOW_SLACK_MS = 30 * 60_000;
// Hela texten syns när man trycker på en störning i Min resa (16 dec 2026), så den får vara längre.
const MAX_TEXT = 600;
const MAX_STOPS = 6;

const arr = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
const str = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

function clip(text, max = MAX_TEXT) {
  const t = str(text);
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const stop = cut.lastIndexOf('. ');
  return stop > max * 0.4 ? cut.slice(0, stop + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
}

function ms(v) {
  const n = Date.parse(String(v || ''));
  return Number.isFinite(n) ? n : null;
}

/** "nu" om den gäller nu eller börjar inom en halvtimme, "planerad" inom en vecka, annars bort. */
export function phaseOf(start, end, nowMs) {
  if (end != null && end < nowMs) return '';
  if (start == null || start <= nowMs + NOW_SLACK_MS) return 'now';
  if (start <= nowMs + PLANNED_DAYS * DAY_MS) return 'planned';
  return '';
}

/** SL:s tunnelbanelinjer heter efter färg i appen ("Gröna linjen 17"), som på tavlan. */
const METRO_COLOUR = { 10: 'Blå', 11: 'Blå', 13: 'Röda', 14: 'Röda', 17: 'Gröna', 18: 'Gröna', 19: 'Gröna' };
const SL_MODE = { BUS: 'Buss', TRAIN: 'Pendeltåg', TRAM: 'Spårväg', SHIP: 'Båt', FERRY: 'Båt', TAXI: 'Taxi' };

export function slLineLabel(line) {
  const des = str(line && line.designation);
  const mode = str(line && line.transport_mode).toUpperCase();
  if (!des) return '';
  if (mode === 'METRO') return METRO_COLOUR[des] ? `${METRO_COLOUR[des]} linjen ${des}` : `Tunnelbana ${des}`;
  return `${SL_MODE[mode] || 'Linje'} ${des}`;
}

function uniq(list) {
  return Array.from(new Set(list.filter(Boolean)));
}

/**
 * SL Deviations (deviations.integration.sl.se/v1/messages?future=true) →
 * [{ id, from, title, text, lines, stops, start, end, phase, severity }].
 */
export function parseSlDeviations(list, nowMs = Date.now()) {
  const out = [];
  for (const d of arr(list)) {
    if (!d) continue;
    const variants = arr(d.message_variants);
    const sv = variants.find((v) => /^sv/i.test(str(v && v.language))) || variants[0] || {};
    const title = clip(sv.header, 140);
    const text = clip(sv.details);
    if (!title && !text) continue;
    const start = ms(d.publish && d.publish.from);
    const end = ms(d.publish && d.publish.upto);
    const phase = phaseOf(start, end, nowMs);
    if (!phase) continue;
    const scope = d.scope || {};
    const lines = uniq(arr(scope.lines).map(slLineLabel));
    const stops = uniq(arr(scope.stop_areas).map((s) => str(s && s.name))).slice(0, MAX_STOPS);
    const importance = Number(d.priority && d.priority.importance_level) || 5;
    out.push({
      id: `sl:${d.deviation_case_id || title}`,
      from: 'SL',
      title,
      text: text && text !== title ? text : '',
      lines,
      stops,
      ...(start != null ? { start } : {}),
      ...(end != null ? { end } : {}),
      phase,
      // SL: 1 är viktigast, 9 minst viktigt. Appen: 3 hög, 2 normal, 1 låg.
      severity: importance <= 3 ? 3 : importance <= 6 ? 2 : 1,
    });
  }
  return out;
}

const VT_MODE = { tram: 'Spårvagn', bus: 'Buss', ferry: 'Båt', train: 'Tåg', taxi: 'Taxi' };

/** Västtrafik Traffic Situations (ext-api.vasttrafik.se/ts/v1/traffic-situations) → samma form. */
export function parseVtSituations(list, nowMs = Date.now()) {
  const out = [];
  for (const s of arr(list)) {
    if (!s) continue;
    const title = clip(s.title, 140);
    const text = clip(s.description);
    if (!title && !text) continue;
    const start = ms(s.startTime);
    const end = ms(s.endTime);
    const phase = phaseOf(start, end, nowMs);
    if (!phase) continue;
    const lines = uniq(
      arr(s.affectedLines).map((l) => {
        const des = str(l && (l.designation || l.name));
        if (!des) return '';
        const mode = VT_MODE[str(l.defaultTransportModeCode || l.transportMode).toLowerCase()] || 'Linje';
        return `${mode} ${des}`;
      })
    );
    const stops = uniq(arr(s.affectedStopPoints).map((p) => str(p && (p.stopAreaName || p.name)))).slice(0, MAX_STOPS);
    const sev = str(s.severity).toLowerCase();
    out.push({
      id: `vt:${s.situationNumber || title}`,
      from: 'Västtrafik',
      title,
      text: text && text !== title ? text : '',
      lines,
      stops,
      ...(start != null ? { start } : {}),
      ...(end != null ? { end } : {}),
      phase,
      severity: sev === 'high' || sev === 'severe' ? 3 : sev === 'low' ? 1 : 2,
    });
  }
  return out;
}

/**
 * Trafikverkets järnvägsmeddelanden (parseOperativeEvents med start) → samma form,
 * med stationernas namn i stället för signaturer.
 */
export function railItems(messages, nameOf = () => '', nowMs = Date.now(), pointOf = () => null) {
  const out = [];
  for (const m of arr(messages)) {
    if (!m) continue;
    const phase = phaseOf(m.start ?? null, m.end ?? null, nowMs);
    if (!phase) continue;
    const stops = uniq(arr(m.signatures).map((s) => str(nameOf(s)))).slice(0, MAX_STOPS);
    const title = str(m.header) || 'Järnvägen';
    // Stationernas lägen, så att sidans filter hittar störningen även från en ort i närheten.
    const pts = uniq(arr(m.signatures).map((s) => {
      const p = pointOf(s);
      return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? `${Math.round(p.lat * 1e3) / 1e3},${Math.round(p.lon * 1e3) / 1e3}` : '';
    }))
      .slice(0, 12)
      .map((x) => x.split(',').map(Number));
    out.push({
      ...(pts.length ? { pts } : {}),
      id: `tv:${m.id}`,
      from: 'Trafikverket',
      title,
      text: m.text && m.text !== title ? m.text : '',
      lines: ['Tåg'],
      stops,
      ...(m.start != null ? { start: m.start } : {}),
      ...(m.end != null ? { end: m.end } : {}),
      phase,
      severity: 2,
    });
  }
  return out;
}

/** Ytterkanterna [syd, väst, nord, öst] för en GeoJSON-yta, för sidans filter. */
export function bboxOf(geometry) {
  let s = 90;
  let w = 180;
  let n = -90;
  let e = -180;
  const walk = (c) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      s = Math.min(s, c[1]);
      n = Math.max(n, c[1]);
      w = Math.min(w, c[0]);
      e = Math.max(e, c[0]);
      return;
    }
    c.forEach(walk);
  };
  walk(geometry && geometry.coordinates);
  return n >= s && e >= w ? [s, w, n, e].map((v) => Math.round(v * 100) / 100) : null;
}

/** SMHI:s aktiva varningar (activeWarnings) → samma form, med bara ytterkanterna kvar av polygonerna. */
export function weatherItems(warnings, nowMs = Date.now()) {
  return arr(warnings)
    .filter(Boolean)
    .map((w) => ({
      ...(bboxOf(w.geometry) ? { bbox: bboxOf(w.geometry) } : {}),
      id: `smhi:${w.id}`,
      from: 'SMHI',
      title: w.text,
      ...(w.textEn ? { titleEn: w.textEn } : {}),
      text: '',
      lines: ['Väder'],
      stops: w.area ? [w.area] : [],
      ...(w.start != null ? { start: w.start } : {}),
      ...(w.end != null ? { end: w.end } : {}),
      phase: phaseOf(w.start ?? null, w.end ?? null, nowMs),
      severity: Math.min(3, w.level || 1),
    }))
    // En varning som redan slutat (eller börjar om mer än en vecka) visas inte som "Nu".
    .filter((w) => w.phase);
}

/** Allvarligast först, sedan det som börjat eller börjar först. */
export function sortItems(items) {
  return [...items].sort(
    (a, b) => b.severity - a.severity || (a.start ?? 0) - (b.start ?? 0) || a.title.localeCompare(b.title, 'sv')
  );
}

/** Hur långt från orten man söker på en störning tas med (Nils: "ta med ett lite större område"). */
export const NEAR_KM = 25;

export function fold(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-‑]/g, ' ')
    .trim();
}

/** Ord för ett trafikslag → vilka linjer de betyder. "tunnelbana" ger alla gröna, röda och blå linjer. */
const MODE_WORDS = [
  [/^(tunnelbana[n]?|t ?bana[n]?|tbana[n]?|metro)$/, /^(grona|roda|bla) linjen|^tunnelbana/],
  [/^(gron[a]?)$/, /^grona linjen/],
  [/^(rod[a]?)$/, /^roda linjen/],
  [/^(bla)$/, /^bla linjen/],
  [/^(pendel|pendeltag(en|et)?)$/, /^pendeltag/],
  [/^(sparvagn(ar|en)?|sparvag(en)?|tvarbanan|lidingobanan|nockebybanan|roslagsbanan|saltsjobanan)$/, /^sparv/],
  [/^(buss(ar|en)?)$/, /^buss/],
  [/^(bat(ar|en)?|farja|farjor|pendelbat)$/, /^bat/],
  [/^(tag(et)?|jarnvag(en)?)$/, /^tag$/],
  [/^(vader|storm|sno|snofall|blast|regn)$/, /^vader$/],
];
/** Fyllnadsord som inte ska krävas i texten: "linje 17", "linjen". */
const FILLER = /^(linje[n]?|nr|mot|vid|i|pa)$/;

function haystack(item) {
  return fold([item.title, item.text, item.from, item.region, ...(item.lines || []), ...(item.stops || [])].join(' '));
}

function wordMatches(item, hay, w) {
  if (FILLER.test(w)) return true;
  // Ett linjenummer är ett helt ord: "4" träffar Buss 4, inte Buss 40.
  // Har störningen linjer jämförs siffran bara med dem, så att "Buss 4" inte träffar "4 december".
  if (/^\d+[a-z]?$/.test(w)) {
    const lines = item.lines || [];
    const where = lines.length && !lines.every((l) => /^(tåg|väder)$/i.test(l)) ? fold(lines.join(' ')) : hay;
    return new RegExp(`(^|\\D)${w}(?![\\da-z])`).test(where);
  }
  // Början av ett ord: "ed" ska inte träffa "Medborgarplatsen" (buggpanelen).
  if (new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(hay)) return true;
  const lines = (item.lines || []).map(fold);
  return MODE_WORDS.some(([word, line]) => word.test(w) && lines.some((l) => line.test(l)));
}

/** Fritextfilter på sidan: station, linje, ort eller ord i texten. Tolerant mot å/ä/ö och versaler. */
export function matchesQuery(item, query) {
  // "T-bana" blir "t bana" när bindestrecket viks bort: håll ihop det.
  const words = fold(query).replace(/\bt\s+bana/g, 'tbana').split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = haystack(item);
  return words.every((w) => wordMatches(item, hay, w));
}

/** Avstånd i km mellan två punkter. */
export function km(a, b) {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}

/**
 * Ligger störningen nära orten man sökt på? Järnvägens stationer (pts), SMHI:s område (bbox)
 * eller en berörd hållplats som ligger inom NEAR_KM (nearStops, vikta namn).
 */
export function isNear(item, place) {
  if (!place || !place.point) return false;
  const p = place.point;
  if ((item.pts || []).some(([lat, lon]) => km(p, { lat, lon }) <= NEAR_KM)) return true;
  if (item.bbox) {
    const [s, w, n, e] = item.bbox;
    if (p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e) return true;
  }
  const near = place.nearStops;
  return Boolean(near && (item.stops || []).some((st) => near.has(fold(st))));
}

/** Smarta filtret: texten eller linjen stämmer, eller störningen ligger nära orten. */
export function smartMatch(item, query, place = null) {
  return matchesQuery(item, query) || isNear(item, place);
}

/**
 * Orten i sökfältet ur hållplatslistan: exakt namn, sedan ortnamn, sedan början av namnet,
 * den mest trafikerade först. `stops` är [{ name, place, lat, lon, daily }].
 * Ger { point, name, nearStops } eller null (då frågar sidan platssöket).
 */
export function placeFromStops(query, stops) {
  const q = fold(query);
  if (q.length < 2 || /^\d+[a-z]?$/.test(q)) return null;
  const list = Array.isArray(stops) ? stops : [];
  const by = (pred) =>
    list.filter(pred).sort((a, b) => (b.daily || 0) - (a.daily || 0))[0];
  const hit =
    by((s) => fold(s.name) === q) ||
    by((s) => fold(s.place) === q) ||
    by((s) => fold(s.name).replace(/\s+(c|central|centralstation|station)$/, '') === q) ||
    (q.length >= 3 ? by((s) => fold(s.name).startsWith(q)) : undefined);
  if (!hit || !Number.isFinite(hit.lat) || !Number.isFinite(hit.lon)) return null;
  return withNearStops({ lat: hit.lat, lon: hit.lon }, hit.place || hit.name, list);
}

/** Punkten och namnen på hållplatserna runt den, för isNear. */
export function withNearStops(point, name, stops) {
  const nearStops = new Set(
    (Array.isArray(stops) ? stops : []).filter((s) => Number.isFinite(s.lat) && km(point, s) <= NEAR_KM).map((s) => fold(s.name))
  );
  return { point, name, nearStops };
}

const DAYS = { sv: ['sön', 'mån', 'tis', 'ons', 'tors', 'fre', 'lör'], en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
const MONTHS = {
  sv: ['jan', 'feb', 'mars', 'apr', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

/** "14:00", "i morgon 06:00" eller "tors 12 dec 06:00", i svensk tid. */
export function whenClock(atMs, nowMs, lang = 'sv') {
  const l = lang === 'en' ? 'en' : 'sv';
  const at = stockholmMinute(atMs);
  const clock = at.slice(11, 16);
  const today = stockholmDay(nowMs);
  const tomorrow = stockholmDay(nowMs + DAY_MS);
  const day = at.slice(0, 10);
  if (day === today) return clock;
  if (day === tomorrow) return `${l === 'en' ? 'tomorrow' : 'i morgon'} ${clock}`;
  const d = new Date(`${day}T12:00:00Z`);
  return `${DAYS[l][d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[l][d.getUTCMonth()]} ${clock}`;
}

/** Tidsraden under en störning: "Från i morgon 06:00", "Till 10:00" eller "Tills vidare". */
export function whenText(item, nowMs, lang = 'sv') {
  const en = lang === 'en';
  if (item.phase === 'planned' && item.start != null) {
    const from = `${en ? 'From' : 'Från'} ${whenClock(item.start, nowMs, lang)}`;
    if (item.end == null) return from;
    // Samma dag: bara klockslaget efter "till" ("Från fre 11 dec 11:00 till 18:00").
    const sameDay = stockholmDay(item.start) === stockholmDay(item.end);
    const to = sameDay ? stockholmMinute(item.end).slice(11, 16) : whenClock(item.end, nowMs, lang);
    return `${from} ${en ? 'to' : 'till'} ${to}`;
  }
  if (item.end != null) return `${en ? 'Until' : 'Till'} ${whenClock(item.end, nowMs, lang)}`;
  return en ? 'Until further notice' : 'Tills vidare';
}
