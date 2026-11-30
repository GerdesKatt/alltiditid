/**
 * Tyskland: DB:s tåg i realtid ur OpenBoards (DB API Marketplace, gratisplanen, 10 anrop/s).
 * Ersätter DB Timetables, som inte tar nya prenumeranter och stängs runt mitten av 2027.
 * Kräver nycklarna DB_CLIENT_ID och DB_API_KEY med prenumeration på OpenBoards.
 * Stationer söks i en inbyggd lista över stora stationer och, om appen prenumererar på
 * StaDa, i DB:s stationsregister. Rena funktioner, testade i test/germany.test.mjs.
 */
import { foldName, nordicRow, tidyRows } from './nordicRow.mjs';

export const DE_PREFIX = 'de:';
export const DB_OPENBOARDS = 'https://apis.deutschebahn.com/db-api-marketplace/apis/open-boards/v1';
export const DB_STADA = 'https://apis.deutschebahn.com/db-api-marketplace/apis/station-data/v2/stations';
export const DB_CREDIT = 'Källa: Deutsche Bahn (OpenBoards)';

/** Tågen vi visar (OpenBoards ger annars bara tåg; buss och spårvagn tas inte med). */
export const DB_TRANSPORT_TYPES = ['HIGH_SPEED_TRAIN', 'INTERCITY_TRAIN', 'INTER_REGIONAL_TRAIN', 'REGIONAL_TRAIN', 'CITY_TRAIN'];

/** Stora stationer som alltid går att hitta, även utan StaDa. EVA-nummer. */
export const DE_STATIONS = [
  ['Hamburg Hbf', '8002549'],
  ['Berlin Hbf', '8011160'],
  ['München Hbf', '8000261'],
  ['Frankfurt (Main) Hbf', '8000105'],
  ['Köln Hbf', '8000207'],
  ['Hannover Hbf', '8000152'],
  ['Düsseldorf Hbf', '8000085'],
  ['Stuttgart Hbf', '8000096'],
  ['Bremen Hbf', '8000050'],
  ['Leipzig Hbf', '8010205'],
  ['Dresden Hbf', '8010085'],
  ['Nürnberg Hbf', '8000284'],
  ['Lübeck Hbf', '8000237'],
  ['Kiel Hbf', '8000199'],
  ['Rostock Hbf', '8010304'],
];

/** Svenska och engelska namn på städerna. */
const DE_ALIASES = { munchen: 'münchen', munich: 'münchen', cologne: 'köln', koln: 'köln', hanover: 'hannover', nuremberg: 'nürnberg', nurnberg: 'nürnberg' };

/** "de:8002549" → "8002549" (EVA-nummer), annars ''. */
export function evaOf(stopId) {
  const id = String(stopId || '').slice(DE_PREFIX.length);
  return /^\d{6,8}$/.test(id) ? id : '';
}

function hit(name, eva) {
  return { id: `${DE_PREFIX}${eva}`, name, place: 'Tyskland', modes: ['Tåg'] };
}

/** Sökträffar ur den inbyggda listan: sökningen ska börja som stadens namn (minst 4 tecken). */
export function knownStationHits(q, limit = 2) {
  let query = foldName(q);
  if (query.length < 4) return [];
  for (const [from, to] of Object.entries(DE_ALIASES)) if (query.startsWith(from)) query = foldName(to) + query.slice(from.length);
  return DE_STATIONS.filter(([name]) => foldName(name).startsWith(query)).slice(0, limit).map(([name, eva]) => hit(name, eva));
}

/** StaDa-svar → sökträffar (huvud-EVA per station). */
export function stadaHits(json, q, limit = 2) {
  const query = foldName(q);
  if (query.length < 4) return [];
  const out = [];
  for (const st of (json && json.result) || []) {
    const evas = Array.isArray(st.evaNumbers) ? st.evaNumbers : [];
    const main = evas.find((e) => e && e.isMain) || evas[0];
    const eva = main && String(main.number || '');
    if (!st.name || !/^\d{6,8}$/.test(eva)) continue;
    if (!foldName(st.name).startsWith(query)) continue;
    out.push(hit(st.name, eva));
    if (out.length >= limit) break;
  }
  return out;
}

/** Frågan till OpenBoards för en stations tavla, från nu och 40 tåg framåt. */
export function openBoardsRequest(eva) {
  return {
    stopPlaceOrStation: { evaNumbers: [eva], boardConfigurations: ['DIRECT'] },
    timeWindow: { entryCount: 40 },
    transportTypes: DB_TRANSPORT_TYPES,
    maxViaStops: 0,
    languages: ['deu'],
  };
}

function stopName(names, eva) {
  return (eva && names.get(String(eva))) || '';
}

/** Linjen som resenären känner igen: "ICE 1075", "RE 8", "S 3". */
function lineText(t) {
  const category = String(t.category || '').trim();
  const line = String((t.line && t.line.name) || '').trim();
  const local = t.type === 'REGIONAL_TRAIN' || t.type === 'CITY_TRAIN';
  if (local && line) {
    if (category && line.toUpperCase().startsWith(category.toUpperCase())) return `${category} ${line.slice(category.length).trim()}`.trim();
    return category ? `${category} ${line}` : line;
  }
  return `${category || 'Tåg'} ${t.journeyNumber || ''}`.trim();
}

/**
 * OpenBoards-svar → tavelrader. Ger ny tid (time när timeType inte är SCHEDULE), spår
 * (platform, annars planerat) och inställt (cancelled eller hela tåget inställt).
 * @param {(iso: string) => string} toLocal ISO med zon → 'YYYY-MM-DDTHH:MM' i svensk tid
 */
export function dbBoard(json, direction, nowLocal, toLocal) {
  const arrivals = direction === 'arrivals';
  const names = new Map();
  for (const sp of (json && json.stopPlaces) || []) {
    const ln = sp.localizedNames || [];
    const n = (ln.find((x) => x.language === 'deu') || ln[0] || {}).name;
    if (sp.evaNumber && n) names.set(String(sp.evaNumber), n);
  }
  const list = (json && (arrivals ? json.arrivals : json.departures)) || [];
  const rows = [];
  for (const d of list) {
    if (!d || !d.timeSchedule || !d.transport) continue;
    const info = d.journeyInfo || {};
    const end = arrivals ? info.differingOrigin || info.origin : info.differingDestination || info.destination;
    const other = stopName(names, end && end.evaNumber);
    if (!other) continue;
    const t = d.transport;
    const realtime = Boolean(d.time) && d.timeType !== 'SCHEDULE';
    const track = (d.platform && d.platform.name) || (d.platformSchedule && d.platformSchedule.name) || '';
    rows.push(
      nordicRow(
        {
          id: `de-${d.journeyId || ''}-${d.departureId || d.arrivalId || d.timeSchedule}`,
          line: lineText(t),
          trainNumber: t.journeyNumber ? String(t.journeyNumber) : '',
          operator: 'DB',
          destination: other,
          planned: d.timeSchedule,
          expected: realtime ? d.time : '',
          realtime,
          cancelled: Boolean(d.cancelled || info.journeyCancelled),
          track: track ? `Spår ${track}` : '',
          mode: t.type === 'CITY_TRAIN' ? 'commuter' : 'train',
        },
        direction,
        toLocal
      )
    );
  }
  return tidyRows(rows, nowLocal);
}
