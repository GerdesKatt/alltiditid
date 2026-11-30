/**
 * En gemensam tavelrad för källorna utanför Sverige (Entur, Digitraffic, Digitransit), i samma
 * form som de svenska raderna. Tiderna visas i svensk tid, som på resten av sidan.
 */

/** Minuter mellan två ISO-tider, avrundat på klockslagen (som de svenska tavlorna). */
function clockDiff(aLocal, bLocal) {
  const a = Date.parse(`${aLocal}:00Z`);
  const b = Date.parse(`${bLocal}:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 60000) : 0;
}

/**
 * @param {object} r
 * @param {string} r.id
 * @param {string} r.line  t.ex. "Tåg R10", "Buss 31"
 * @param {string} r.operator
 * @param {string} r.destination
 * @param {string} r.planned ISO-tid med zon
 * @param {string} [r.expected] ISO-tid med zon
 * @param {boolean} r.realtime
 * @param {boolean} [r.cancelled]
 * @param {string} [r.track] "Spår 4", "Läge B"
 * @param {string} [r.deviation]
 * @param {string} r.mode 'train' | 'commuter' | 'subway' | 'tram' | 'bus' | 'ferry'
 * @param {string} [r.trainNumber]
 * @param {string} direction 'departures' | 'arrivals'
 * @param {(iso: string) => string} toLocal ISO → 'YYYY-MM-DDTHH:MM' i svensk tid
 */
export function nordicRow(r, direction, toLocal) {
  const plannedLocal = toLocal(r.planned);
  const atLocal = r.expected ? toLocal(r.expected) : plannedLocal;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(plannedLocal) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(atLocal)) return null;
  const diff = r.realtime && !r.cancelled ? clockDiff(plannedLocal, atLocal) : 0;
  const late = diff > 0;
  return {
    id: r.id,
    line: r.line,
    ...(r.trainNumber ? { trainNumber: r.trainNumber } : {}),
    operator: r.operator || 'Trafikoperatör',
    destination: r.destination || '',
    scheduledTime: plannedLocal.slice(11),
    newTime: late ? atLocal.slice(11) : '',
    estimatedTime: atLocal.slice(11),
    expectedAt: atLocal,
    delayMinutes: late ? diff : 0,
    ...(diff < 0 ? { earlyMinutes: -diff } : {}),
    status: r.cancelled ? 'cancelled' : late ? 'delayed' : 'on-time',
    hasRealtime: Boolean(r.realtime),
    track: r.track || '',
    ...(r.deviation ? { deviation: r.deviation } : {}),
    viaStops: [],
    directionType: direction === 'arrivals' ? 'arrivals' : 'departures',
    transportMode: r.mode,
  };
}

/** Rader som redan gått (mer än två minuter sedan) tas bort, resten sorteras på väntad tid. */
export function tidyRows(rows, nowLocal, max = 40) {
  const cutoff = Date.parse(`${nowLocal}:00Z`) - 2 * 60000;
  return rows
    .filter(Boolean)
    .filter((r) => Date.parse(`${r.expectedAt}:00Z`) >= cutoff)
    .sort((a, b) => a.expectedAt.localeCompare(b.expectedAt))
    .slice(0, max);
}

/** Gemener utan accenter och å/ä/ö/ø/æ, för att jämföra namn. */
export function foldName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'a')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}
