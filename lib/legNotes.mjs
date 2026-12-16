/**
 * Störningstexter på reseplanerarens resor (Nils 9 dec 2026: "störningstexter i sökresultaten").
 * Samma listor som sidan Störningar (lib/disruptionsPage.mjs, lib/serviceAlerts.mjs): varje
 * del av resan får högst två texter som gäller när delen går. Rena funktioner, testade i
 * test/legnotes.test.mjs.
 */
import { fold } from './disruptionsPage.mjs';
import { lineMentioned } from './serviceAlerts.mjs';
import { parseStockholm } from './sweTime.mjs';

const MAX_NOTES = 2;

/** Trafikslaget i en linjetext från SL eller Västtrafik ("Gröna linjen 17" → subway). */
function family(label) {
  const l = fold(label);
  if (/linjen|tunnelbana/.test(l)) return 'subway';
  if (/pendeltag/.test(l)) return 'commuter';
  if (/buss/.test(l)) return 'bus';
  if (/sparv/.test(l)) return 'tram';
  if (/bat/.test(l)) return 'ferry';
  if (/tag/.test(l)) return 'train';
  return '';
}
const designation = (label) => (/(\S+)$/.exec(String(label || '').trim())?.[1] || '').toUpperCase();

/** "Lund C", "Lund Centralstation" och "Lund central" är samma station. */
function stationKey(name) {
  return fold(name)
    .replace(/\s+(c|central|centralstation|centralen|station|stn|resecentrum)$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sameLine(itemLine, leg) {
  if (designation(itemLine) !== designation(leg.line)) return false;
  const f = family(itemLine);
  // Pendeltåg och tunnelbana kallas ibland "tåg": godta samma nummer inom spårtrafiken.
  return !f || f === leg.mode || (f === 'train' && (leg.mode === 'commuter' || leg.mode === 'train'));
}

function matches(item, leg) {
  const ends = [stationKey(leg.from.name), stationKey(leg.to.name)].filter(Boolean);
  const nearEnds = () => (item.stops || []).some((s) => ends.includes(stationKey(s)));
  const agency = fold(`${leg.agency || ''} ${leg.operator || ''}`);
  if (item.from === 'Trafikverket') return (leg.mode === 'train' || leg.mode === 'commuter') && nearEnds();
  if (item.from === 'SMHI') return false;
  if (item.from === 'SL') {
    if (!/(^|\s)sl(\s|$)|storstockholm/.test(agency)) return false;
    return (item.lines || []).some((l) => sameLine(l, leg)) || (!(item.lines || []).length && nearEnds());
  }
  if (item.from === 'Västtrafik') {
    if (!/vasttrafik/.test(agency)) return false;
    return (item.lines || []).some((l) => sameLine(l, leg)) || (!(item.lines || []).length && nearEnds());
  }
  // Regionala bolag (lib/serviceAlerts.mjs): rätt bolag, och linjen eller en hållplats nämns.
  const who = fold(item.from).split(' ').find((w) => w.length >= 3 && w !== 'lanstrafiken') || fold(item.from);
  if (!agency.includes(who)) return false;
  if (lineMentioned(item.lines, leg.line)) return true;
  // Texten gäller andra linjer: inte den här delen.
  if ((item.lines || []).length) return false;
  const hay = fold(`${item.title} ${item.text}`);
  // Ett tåg berörs inte av en stängd busshållplats (Nils 10 dec 2026: "Stängd hållplats" på
  // tåget Lund C–Helsingborg C).
  const rail = leg.mode === 'train' || leg.mode === 'commuter';
  const railText = /tag|spar|perrong|jarnvag/.test(hay);
  if (rail && !railText) return false;
  // Och tvärtom: inga tåg mellan Lund och Helsingborg är ingen störning för bussen från Helsingborg C.
  if (!rail && railText && !/buss|hallplats|lage|ersattningstrafik/.test(hay)) return false;
  // Hållplatsens hela namn ("helsingborg c"), aldrig bara orten: "Helsingborg" står i varje
  // stängd busshållplats i stan.
  const names = [leg.from.name, leg.to.name].flatMap(stopForms);
  return names.some((e) => e.length >= 4 && new RegExp(`(^|[^a-z0-9])${e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(hay));
}

const STATION_SUFFIX = /\s+(c|central|centralstation|centralen|station|stn|resecentrum)$/;
/** "Lund Centralstation" → "lund centralstation", "lund c", "lund central"…; "Dalby" → "dalby". */
function stopForms(name) {
  const full = fold(name).replace(/\s+/g, ' ').trim();
  if (!full) return [];
  if (!STATION_SUFFIX.test(full)) return [full];
  const base = full.replace(STATION_SUFFIX, '');
  return [full, ...['c', 'central', 'centralstation', 'centralen', 'station', 'resecentrum'].map((x) => `${base} ${x}`)];
}

/** Gäller störningen när delen går? */
function activeAt(item, ms) {
  if (!Number.isFinite(ms)) return item.phase === 'now';
  return (item.start == null || item.start <= ms + 15 * 60_000) && (item.end == null || item.end >= ms);
}

/**
 * Resan med `notes` på de delar som berörs: [{ text, from, detail?, stops? }], allvarligast först.
 * @param {{ depDate?: string, legs: any[] }} trip
 * @param {any[]} items listorna från gatherDisruptions
 */
export function legNotes(trip, items, { now = Date.now() } = {}) {
  if (!trip || !Array.isArray(trip.legs) || !Array.isArray(items) || items.length === 0) return trip;
  let changed = false;
  const legs = trip.legs.map((leg) => {
    if (!leg || leg.kind !== 'ride' || leg.anchor) return leg;
    const at = parseStockholm(`${leg.from.date || trip.depDate}T${leg.from.time}`);
    const titles = new Set();
    const hits = items
      .filter((it) => activeAt(it, at ?? now) && matches(it, leg))
      .sort((a, b) => b.severity - a.severity)
      // Två larm med samma rubrik ("Stängd hållplats") syns som en.
      .filter((it) => !titles.has(it.title) && titles.add(it.title))
      .slice(0, MAX_NOTES)
      .map((it) => ({
        text: it.title,
        from: it.from,
        // Hela texten och hållplatserna, så att raden kan öppnas (Nils 16 dec 2026: "Hållplats
        // flyttad Sockengränd" sa inte vilken hållplats, och gick inte att trycka på).
        ...(it.text && it.text !== it.title ? { detail: it.text } : {}),
        ...((it.stops || []).length ? { stops: it.stops.slice(0, 6) } : {}),
      }));
    if (!hits.length) return leg;
    changed = true;
    // Bolagets egna meddelanden (lib/plan.mjs rideFlags) ligger kvar först.
    const own = Array.isArray(leg.notes) ? leg.notes : [];
    const seen = new Set(own.map((n) => n.text));
    return { ...leg, notes: [...own, ...hits.filter((h) => !seen.has(h.text))].slice(0, MAX_NOTES + 1) };
  });
  return changed ? { ...trip, legs } : trip;
}
