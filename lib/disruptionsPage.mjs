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
const MAX_TEXT = 320;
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
export function railItems(messages, nameOf = () => '', nowMs = Date.now()) {
  const out = [];
  for (const m of arr(messages)) {
    if (!m) continue;
    const phase = phaseOf(m.start ?? null, m.end ?? null, nowMs);
    if (!phase) continue;
    const stops = uniq(arr(m.signatures).map((s) => str(nameOf(s)))).slice(0, MAX_STOPS);
    const title = str(m.header) || 'Järnvägen';
    out.push({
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

/** SMHI:s aktiva varningar (activeWarnings) → samma form, utan polygonerna. */
export function weatherItems(warnings, nowMs = Date.now()) {
  return arr(warnings)
    .filter(Boolean)
    .map((w) => ({
      id: `smhi:${w.id}`,
      from: 'SMHI',
      title: w.text,
      ...(w.textEn ? { titleEn: w.textEn } : {}),
      text: '',
      lines: ['Väder'],
      stops: w.area ? [w.area] : [],
      ...(w.start != null ? { start: w.start } : {}),
      ...(w.end != null ? { end: w.end } : {}),
      phase: phaseOf(w.start ?? null, w.end ?? null, nowMs) || 'now',
      severity: Math.min(3, w.level || 1),
    }));
}

/** Allvarligast först, sedan det som börjat eller börjar först. */
export function sortItems(items) {
  return [...items].sort(
    (a, b) => b.severity - a.severity || (a.start ?? 0) - (b.start ?? 0) || a.title.localeCompare(b.title, 'sv')
  );
}

/** Fritextfilter på sidan: station, linje, ort eller ord i texten. Tolerant mot å/ä/ö och versaler. */
export function matchesQuery(item, query) {
  const fold = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold([item.title, item.text, item.from, ...(item.lines || []), ...(item.stops || [])].join(' '));
  return words.every((w) => hay.includes(w));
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
