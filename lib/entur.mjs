/**
 * Norge via Entur (Journey Planner v3 och Geocoder v3): tåg, buss, T-bana, spårvagn och båt
 * i realtid för hela Norge. Öppen tjänst utan nyckel, licens NLOD; varje anrop har
 * huvudet ET-Client-Name. Villkor: säg att datan kommer från Entur (developer.entur.no).
 * Rena funktioner, testade i test/entur.test.mjs.
 */
import { foldName, nordicRow, tidyRows } from './nordicRow.mjs';

export const ENTUR_PREFIX = 'no:';
export const ENTUR_JP = 'https://api.entur.io/journey-planner/v3/graphql';
export const ENTUR_GEOCODER = 'https://api.entur.io/geocoder/v3/autocomplete';
export const ENTUR_CLIENT = 'alltiditid-reseapp';
export const ENTUR_CREDIT = 'Inneholder data under Norsk lisens for offentlige data (NLOD) tilgjengeliggjort av Entur AS';

const MODE = {
  rail: ['train', 'Tåg'],
  metro: ['subway', 'T-bana'],
  tram: ['tram', 'Spårvagn'],
  bus: ['bus', 'Buss'],
  coach: ['bus', 'Buss'],
  water: ['ferry', 'Båt'],
  cableway: ['other', 'Linbana'],
  funicular: ['other', 'Bergbana'],
};

const SEARCH_MODE = { rail: 'Tåg', metro: 'T-bana', tram: 'Spårvagn', bus: 'Buss', coach: 'Buss', water: 'Båt' };

/** Entur-id för en hållplats: "no:NSR:StopPlace:337" → "NSR:StopPlace:337", annars ''. */
export function enturStopId(stopId) {
  const id = String(stopId || '').slice(ENTUR_PREFIX.length);
  return /^NSR:StopPlace:\d{1,9}$/.test(id) ? id : '';
}

/** GraphQL-frågan för en tavla, med id och antal som variabler. */
export function enturBoardQuery(id, direction, count = 40, extra = true) {
  return {
    query: `query Board($id: String!, $n: Int!, $ad: ArrivalDeparture) {
  stopPlace(id: $id) {
    name
    estimatedCalls(numberOfDepartures: $n, timeRange: 86400, arrivalDeparture: $ad, includeCancelledTrips: true) {
      aimedDepartureTime expectedDepartureTime aimedArrivalTime expectedArrivalTime
      realtime cancellation${extra ? ' predictionInaccurate occupancyStatus' : ''}
      quay { publicCode }
      destinationDisplay { frontText }
      serviceJourney { id transportMode line { publicCode name transportMode authority { name } } journeyPattern { line { publicCode } } }
      situations { summary { value language }${extra ? ' advice { value language }' : ''} }
    }
  }
}`,
    variables: { id, n: count, ad: direction === 'arrivals' ? 'arrivals' : 'departures' },
  };
}

/** Enturs occupancyStatus → appens trängselnivå. */
const ENTUR_OCCUPANCY = {
  empty: 'seats',
  manyseatsavailable: 'seats',
  fewseatsavailable: 'few',
  standingroomonly: 'full',
  crushedstandingroomonly: 'full',
  full: 'full',
  notacceptingpassengers: 'full',
};

/** Texten på norska (eller den första) ur en lista med språkversioner. */
function textOf(list) {
  const all = Array.isArray(list) ? list : [];
  const nb = all.find((t) => /^(nb|no|nob)$/i.test(String(t?.language || '')));
  return String((nb || all[0])?.value || '').trim();
}

/** Entur-svaret som tavelrader. `toLocal` gör om en ISO-tid till svensk lokal tid. */
export function enturBoard(data, direction, nowLocal, toLocal) {
  const calls = data?.data?.stopPlace?.estimatedCalls;
  if (!Array.isArray(calls)) return [];
  const arrivals = direction === 'arrivals';
  const rows = calls.map((c, i) => {
    const sj = c.serviceJourney || {};
    const line = sj.line || sj.journeyPattern?.line || {};
    const [mode, word] = MODE[String(sj.transportMode || line.transportMode || '').toLowerCase()] || ['bus', 'Linje'];
    const code = String(line.publicCode || '').trim();
    const planned = arrivals ? c.aimedArrivalTime : c.aimedDepartureTime;
    const expected = arrivals ? c.expectedArrivalTime : c.expectedDepartureTime;
    if (!planned) return null;
    const quay = String(c.quay?.publicCode || '').trim();
    const first = (Array.isArray(c.situations) ? c.situations : []).find((s) => textOf(s.summary));
    // Rubrik och råd ("Bruk buss for tog"), som SL-texten på svenska tavlor.
    const situation = first ? [textOf(first.summary), textOf(first.advice)].filter(Boolean).join(' – ') : '';
    const occupancy = ENTUR_OCCUPANCY[String(c.occupancyStatus || '').toLowerCase()] || '';
    const row = nordicRow(
      {
        id: `no-${sj.id || i}-${planned}`,
        line: code ? `${word} ${code}` : word,
        operator: String(line.authority?.name || '').trim(),
        destination: String(c.destinationDisplay?.frontText || '').trim(),
        planned,
        expected,
        realtime: Boolean(c.realtime),
        cancelled: Boolean(c.cancellation),
        track: quay ? `${mode === 'train' ? 'Spår' : 'Läge'} ${quay}` : '',
        deviation: situation,
        mode,
      },
      direction,
      toLocal
    );
    if (row && occupancy && !c.cancellation) row.occupancy = occupancy;
    // Entur säger att prognosen är osäker: raden visar den som "ca".
    if (row && c.predictionInaccurate && row.status === 'delayed') row.prelim = true;
    return row;
  });
  return tidyRows(rows, nowLocal);
}

/**
 * Geocoderns svar som sökträffar, bara norska hållplatser vars namn börjar som sökningen
 * (så att "Lund" inte ger norska träffar före svenska).
 */
export function enturHits(geojson, q, limit = 3) {
  const query = foldName(q);
  if (query.length < 3) return [];
  const out = [];
  for (const f of Array.isArray(geojson?.features) ? geojson.features : []) {
    const p = f?.properties || {};
    const id = String(p.id || '');
    if (!/^NSR:StopPlace:\d+$/.test(id)) continue;
    const country = String(p.address?.countryCode || 'no').toLowerCase();
    if (country !== 'no') continue;
    const name = String(p.names?.default || p.name || '').trim();
    if (!name || !foldName(name).startsWith(query)) continue;
    const modes = Array.from(
      new Set((Array.isArray(p.transportModes) ? p.transportModes : []).map((m) => SEARCH_MODE[String(m?.mode || m || '').toLowerCase()]).filter(Boolean))
    );
    const place = String(p.address?.locality || p.address?.county || '').trim();
    out.push({
      id: `${ENTUR_PREFIX}${id}`,
      name,
      place: place && foldName(place) !== foldName(name) ? `${place}, Norge` : 'Norge',
      ...(modes.length ? { modes } : {}),
    });
    if (out.length >= limit) break;
  }
  return out;
}
