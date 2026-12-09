/**
 * Läget för ett bokat tåg mellan påstigning och avstigning, ur Trafikverkets hela resa
 * (action=train). Rena funktioner, testas i test/trainlive.test.mjs.
 *
 * Varför (Nils 8 dec 2026): tåg 535 stod still efter en olycka. Trafikverket visade
 * "Invänta tid" och "Olycka" på Hässleholm, Lund och Malmö, men Min resa sade "Kliv av om
 * 28 min" och sedan "Framme", eftersom kortet bara läste ankomstens prognos (som saknades)
 * och räknade på tidtabellen. Här läses också avvikelserna och om tåget faktiskt har kommit.
 */
import { stationKey } from './carInstead.mjs';

/** Avvikelser som betyder att ingen ny tid finns: tiden går inte att räkna på. */
const UNKNOWN_RE = /invänta tid|ny tid saknas|tid saknas|ingen prognos/i;
/** Avvikelser som säger hur tåget går, inte varför. De blir aldrig "orsaken". */
const STATUS_RE =
  /invänta tid|ny tid|tid saknas|prel|inställ|spårändr|spår\s|påstigning|avstigning|biljett|kort tåg|vagn|ersätt|buss|stannar|byte|plattform|ändrad/i;

const same = (a, b) => a === b || stationKey(a) === stationKey(b);

/**
 * @param {{ name: string, track?: string, cancelled?: boolean, passed?: boolean, deviation?: string[],
 *   departure?: { scheduled: string, estimated?: string, actual?: string },
 *   arrival?: { scheduled: string, estimated?: string, actual?: string } }[]} stops
 * @param {string} fromName påstigningen
 * @param {string} toName avstigningen
 * @returns {null | { rtTime: string, track: string, cancelled: boolean, arrRt: string,
 *   departed: boolean, arrived: boolean, unknown: boolean, reason: string, where: string }}
 */
export function trainLive(stops, fromName, toName) {
  const list = Array.isArray(stops) ? stops : [];
  const fromIdx = list.findIndex((x) => same(x.name, fromName));
  if (fromIdx < 0) return null;
  let toIdx = list.findIndex((x, i) => i > fromIdx && same(x.name, toName));
  if (toIdx < 0) toIdx = -1;
  const from = list[fromIdx];
  const to = toIdx >= 0 ? list[toIdx] : null;
  const departed = Boolean(from.departure?.actual);
  // Framme också när Trafikverket har missat ankomsten men tåget har en faktisk tid längre fram.
  const arrived = Boolean(to && (to.arrival?.actual || to.departure?.actual || list.slice(toIdx + 1).some((s) => s.arrival?.actual || s.departure?.actual)));
  // Stationerna tåget har kvar fram till avstigningen: där syns ett stopp först.
  const ahead = to ? list.slice(fromIdx + (departed ? 1 : 0), toIdx + 1).filter((s) => !s.passed || s === to) : [];
  const texts = arrived ? [] : ahead.flatMap((s) => (Array.isArray(s.deviation) ? s.deviation : []));
  const unknown = !arrived && texts.some((d) => UNKNOWN_RE.test(d));
  const reason = arrived ? '' : texts.find((d) => !STATUS_RE.test(d)) || '';
  // "Prel. tid": prognosen finns men kan ändras.
  const prelim = !arrived && !unknown && texts.some((d) => /prel/i.test(d));
  // Sista stationen tåget har lämnat eller står vid, för "efter Alvesta".
  let where = '';
  for (const s of list) if (s.departure?.actual || s.arrival?.actual) where = s.name;
  // Kortad resa: avstigningen är inställd men tåget går en bit till. Då slutar det på den sista
  // stationen före avstigningen som inte är inställd (tåget vänder i Hässleholm).
  let endsAt = '';
  if (to?.cancelled && !from.cancelled) {
    for (let i = toIdx - 1; i > fromIdx; i--) {
      if (!list[i].cancelled) {
        endsAt = list[i].name;
        break;
      }
    }
  }
  // Ersättningsbuss: första stationen kvar som "Ersätts av buss". Bytet görs på stationen före.
  let busFrom = '';
  if (!arrived && to) {
    const k = list.findIndex((s, i) => i > fromIdx && i <= toIdx && !s.passed && (s.bus || (s.deviation || []).some((d) => /ersätts av buss|ersättningsbuss|buss ersätter/i.test(d))));
    // Buss redan från påstigningen (busAtStart nedan) är inget byte på vägen.
    if (k > fromIdx && !(k - 1 === fromIdx && from.bus && !departed)) busFrom = list[k - 1].name;
  }
  // Trafikverket kör sträckan med buss redan från påstigningen (TypeOfTraffic "Buss"), eller
  // tåget stannar men du får inte kliva på eller av ("Påstigning ej tillåten", lib/trainNotes.mjs).
  const busAtStart = !departed && from.bus ? from.bus : '';
  return {
    rtTime: from.departure?.actual || from.departure?.estimated || '',
    // En buss går inte från ett spår.
    track: busAtStart ? '' : from.track || '',
    busAtStart,
    noBoarding: Boolean(!departed && from.noBoarding),
    noAlighting: Boolean(to && !arrived && to.noAlighting),
    cancelled: Boolean(from.cancelled || (to?.cancelled && !endsAt)),
    endsAt,
    busFrom,
    prelim,
    arrRt: to ? to.arrival?.actual || to.arrival?.estimated || '' : '',
    departed,
    arrived,
    unknown,
    reason,
    where,
  };
}

/**
 * Hur länge ett bokat tåg följs efter sin ankomst enligt tidtabellen. Ett tåg som står still
 * kan bli timmar sent; kortet ska inte släppa det och säga "Framme" bara för att tiden gått.
 */
export const LIVE_AFTER_ARRIVAL_MS = 6 * 3600_000;
