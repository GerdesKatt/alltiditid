/**
 * Störningar för hela linjer hos de regionala trafikbolagen (Skånetrafiken, UL, Östgötatrafiken
 * med flera) ur GTFS Sweden 3 Realtime ServiceAlerts (Nils 9 dec 2026). SL och Västtrafik har
 * egna, rikare källor (lib/disruptionsPage.mjs) och hämtas inte här.
 *
 * GTFS Realtime (protobuf), bara det som behövs:
 * FeedMessage { 2: FeedEntity }   FeedEntity { 1: id, 5: Alert }
 * Alert { 1: TimeRange active_period, 5: EntitySelector informed_entity, 6: cause, 7: effect,
 *         10: TranslatedString header_text, 11: TranslatedString description_text, 14: severity_level }
 * TimeRange { 1: start, 2: end }   TranslatedString { 1: Translation { 1: text, 2: language } }
 * EntitySelector { 2: route_id, 3: route_type, 4: TripDescriptor trip, 5: stop_id }   TripDescriptor { 1: trip_id }
 *
 * Linje- och hållplats-id i flödet är GTFS-id utan namn, så linjerna läses ur texten
 * ("Linje 5", "Buss 171", "Pågatåg"). Rena funktioner, testade i test/servicealerts.test.mjs.
 */
import { fields } from './gtfsrt.mjs';
import { phaseOf } from './disruptionsPage.mjs';

/** Kortar vid ett ordslut med "…", inte mitt i ett ord. */
function cut(text, max) {
  const t = String(text || '');
  return t.length <= max ? t : `${t.slice(0, max).replace(/\s+\S*$/, '')}…`;
}

const utf8 = new TextDecoder();

/** Operatörerna i GTFS Sweden 3 med ServiceAlerts, med namnet appen visar och var de kör. */
export const ALERT_OPERATORS = [
  ['ul', 'UL', 'Uppsala län'],
  ['skane', 'Skånetrafiken', 'Skåne'],
  ['otraf', 'Östgötatrafiken', 'Östergötland'],
  ['jlt', 'JLT', 'Jönköpings län'],
  ['krono', 'Länstrafiken Kronoberg', 'Kronoberg'],
  ['klt', 'KLT', 'Kalmar län'],
  ['blekinge', 'Blekingetrafiken', 'Blekinge'],
  ['varm', 'Värmlandstrafik', 'Värmland'],
  ['orebro', 'Länstrafiken Örebro', 'Örebro län'],
  ['vastmanland', 'VL', 'Västmanland'],
  ['dt', 'Dalatrafik', 'Dalarna'],
  ['xt', 'X-trafik', 'Gävleborg'],
  ['dintur', 'Din Tur', 'Västernorrland'],
  ['gotland', 'Region Gotland', 'Gotland'],
];

function translated(bytes) {
  const out = [];
  fields(bytes, (n, tr) => {
    if (n !== 1 || !(tr instanceof Uint8Array)) return;
    let text = '';
    let lang = '';
    fields(tr, (tn, tv) => {
      if (tn === 1 && tv instanceof Uint8Array) text = utf8.decode(tv);
      if (tn === 2 && tv instanceof Uint8Array) lang = utf8.decode(tv);
    });
    if (text) out.push({ text, lang });
  });
  // Svenska först, annars det första.
  return (out.find((t) => /^sv/i.test(t.lang)) || out.find((t) => !t.lang) || out[0] || { text: '' }).text;
}

/** Råa larm ur ServiceAlertsSweden.pb: [{ id, header, description, periods, routes, stops, severity, effect }]. */
export function readServiceAlerts(bytes) {
  const out = [];
  try {
    fields(bytes, (n, entity) => {
      if (n !== 2 || !(entity instanceof Uint8Array)) return;
      let id = '';
      let alert = null;
      fields(entity, (en, ev) => {
        if (en === 1 && ev instanceof Uint8Array) id = utf8.decode(ev);
        if (en === 5 && ev instanceof Uint8Array) alert = ev;
      });
      if (!alert) return;
      const a = { id, header: '', description: '', periods: [], routes: [], stops: [], trips: [], severity: 0, effect: 0 };
      fields(alert, (an, av) => {
        if (an === 1 && av instanceof Uint8Array) {
          const p = {};
          fields(av, (pn, pv) => {
            if (pn === 1 && typeof pv === 'number') p.start = pv * 1000;
            if (pn === 2 && typeof pv === 'number') p.end = pv * 1000;
          });
          a.periods.push(p);
        } else if (an === 5 && av instanceof Uint8Array) {
          fields(av, (sn, sv) => {
            if (sn === 2 && sv instanceof Uint8Array) a.routes.push(utf8.decode(sv));
            if (sn === 5 && sv instanceof Uint8Array) a.stops.push(utf8.decode(sv));
            if (sn === 4 && sv instanceof Uint8Array) {
              fields(sv, (tn, tv) => {
                if (tn === 1 && tv instanceof Uint8Array) a.trips.push(utf8.decode(tv));
              });
            }
          });
        } else if (an === 7 && typeof av === 'number') a.effect = av;
        else if (an === 10 && av instanceof Uint8Array) a.header = translated(av);
        else if (an === 11 && av instanceof Uint8Array) a.description = translated(av);
        else if (an === 14 && typeof av === 'number') a.severity = av;
      });
      out.push(a);
    });
  } catch {
    // Avklippt flöde: det som hann läsas gäller.
  }
  return out;
}

/**
 * GTFS-RT Effect som kort text för en etikett. Bara de som säger något mer än rubriken:
 * 1 NO_SERVICE, 2 REDUCED_SERVICE, 3 SIGNIFICANT_DELAYS, 4 DETOUR, 9 STOP_MOVED.
 */
export function effectLabel(effect) {
  return { 1: 'Inställt', 2: 'Glesare trafik', 3: 'Stora förseningar', 4: 'Omledd', 9: 'Hållplatsen flyttad' }[effect] || '';
}

/**
 * Larmet gäller bara vissa turer (trip i informed_entity utan route_id), inte hela linjen.
 * Då ska appen inte säga att linjen är störd.
 */
export function onlySomeTrips(a) {
  return Boolean(a && Array.isArray(a.trips) && a.trips.length > 0 && (!a.routes || a.routes.length === 0));
}

/** Rubriken med effekt först ("Omledd: …") och "vissa turer" när det inte gäller hela linjen. */
function decorate(title, a) {
  const label = effectLabel(a.effect);
  let t = title;
  if (label && !new RegExp(label.split(' ')[0].slice(0, 6), 'i').test(t)) t = `${label}: ${t}`;
  if (onlySomeTrips(a) && !/vissa turer|enstaka tur/i.test(t)) t = `${t} (vissa turer)`;
  return t;
}

const MODE_WORD = [
  [/^(buss|stadsbuss|regionbuss|expressbuss|nattbuss)$/i, 'Buss'],
  [/^(spårvagn|spårväg)$/i, 'Spårvagn'],
  [/^(tåg|upptåget|pågatåg|krösatåg|östgötapendeln|tåget)$/i, 'Tåg'],
  [/^(båt|färja)$/i, 'Båt'],
];

/**
 * Linjerna som nämns i texten: "linje 5" och "linjerna 5, 7 och 8" blir "Linje 5"…;
 * "buss 171" blir "Buss 171"; namngivna tåg ("Pågatåg", "Upptåget") blir sig själva.
 */
export function linesInText(text) {
  const t = String(text || '');
  const out = new Set();
  const re = /\b(linje(?:rna|n)?|buss(?:linje|linjerna|arna)?|stadsbuss|regionbuss|expressbuss|nattbuss|spårvagn(?:slinje)?)\s+((?:\d{1,4}[A-Z]?)(?:\s*(?:,|och|&|\/|-|–)\s*\d{1,4}[A-Z]?)*)/gi;
  let m;
  while ((m = re.exec(t))) {
    const word = m[1].toLowerCase();
    const kind = word.startsWith('spårvagn') ? 'Spårvagn' : word.startsWith('linje') ? 'Linje' : 'Buss';
    for (const n of m[2].split(/\s*(?:,|och|&|\/|-|–)\s*/)) if (n) out.add(`${kind} ${n.toUpperCase()}`);
  }
  for (const name of t.match(/\b(Pågatåg(?:en)?|Krösatåg(?:en)?|Upptåget|Östgötapendeln|Tåg i Bergslagen)\b/g) || []) {
    out.add(name.replace(/en$/, ''));
  }
  return Array.from(out).slice(0, 12);
}

/**
 * Råa larm → samma form som sidan Störningar använder (lib/disruptionsPage.mjs), med
 * operatören som avsändare. Det som slutat eller börjar om mer än en vecka tas bort.
 */
export function alertItems(raw, operator, label, region, nowMs = Date.now()) {
  const out = [];
  const seen = new Set();
  for (const a of Array.isArray(raw) ? raw : []) {
    const title = String(a.header || '').replace(/\s+/g, ' ').trim();
    const text = String(a.description || '').replace(/\s+/g, ' ').trim();
    if (!title && !text) continue;
    // Den period som gäller nu, annars den första som kommer.
    const periods = a.periods && a.periods.length ? a.periods : [{}];
    const live = periods.find((p) => phaseOf(p.start ?? null, p.end ?? null, nowMs) === 'now') || periods.find((p) => phaseOf(p.start ?? null, p.end ?? null, nowMs));
    if (!live) continue;
    const phase = phaseOf(live.start ?? null, live.end ?? null, nowMs);
    const key = `${title}|${text.slice(0, 60)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `${operator}:${a.id || key}`,
      from: label,
      region,
      title: cut(decorate(title || text, a), 200),
      text: title && text && text !== title ? cut(text, 400) : '',
      lines: linesInText(`${title} ${text}`),
      stops: [],
      ...(effectLabel(a.effect) ? { effect: effectLabel(a.effect) } : {}),
      ...(onlySomeTrips(a) ? { someTrips: true } : {}),
      ...(live.start != null ? { start: live.start } : {}),
      ...(live.end != null ? { end: live.end } : {}),
      phase,
      // GTFS-RT severity_level: 4 SEVERE, 3 WARNING, 2 INFO. Effekt 1 NO_SERVICE är alltid hög.
      severity: a.severity === 4 || a.effect === 1 ? 3 : a.severity === 2 ? 1 : 2,
    });
  }
  return out;
}

/** "Buss 171" och "Linje 171" är samma linje på tavlan; "Tåg" täcker operatörens tåg. */
export function lineMentioned(itemLines, boardLine) {
  const des = /(\S+)$/.exec(String(boardLine || '').trim())?.[1]?.toUpperCase() || '';
  const kind = /^(\S+)/.exec(String(boardLine || '').trim())?.[1]?.toLowerCase() || '';
  return (itemLines || []).some((l) => {
    const [k, n] = [l.split(' ')[0].toLowerCase(), (l.split(' ').pop() || '').toUpperCase()];
    if (/^(pågatåg|krösatåg|upptåget|östgötapendeln)$/i.test(l)) return new RegExp(l.slice(0, 5), 'i').test(boardLine);
    if (!des || n !== des) return false;
    return k === 'linje' || k === kind || (k === 'buss' && /buss/.test(kind)) || (k === 'spårvagn' && /spårv/.test(kind));
  });
}
