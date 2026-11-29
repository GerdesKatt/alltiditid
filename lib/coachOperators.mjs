// Fjärrbussarna (och Snälltåget): kommersiella bolag som finns i Trafiklabs data
// men som ingen hittar genom att söka på bolagets namn, eftersom sökningen bara
// letar bland hållplatser. Här står bolagen och deras största hållplatser, så att
// "Flixbus" eller "Bus4You" ger något att välja.
//
// Hållplatserna är kontrollerade mot alltiditid.se 29 nov 2026: bolaget hade avgångar
// där en vanlig måndag. Id:t är det sökningen ger för orten.

/** @typedef {{ id: string, name: string }} Hub */
/** @typedef {{ key: string, brand: string, words: string[], match: RegExp, hubs: Hub[] }} CoachOperator */

const CITYTERMINALEN = { id: '740000622', name: 'Stockholm Cityterminalen' };
const NILS_ERICSON = { id: '740020483', name: 'Göteborg Nils Ericsonterminalen' };
const ARLANDA = { id: '740098197', name: 'Arlanda' };
const MALMO = { id: '740098548', name: 'Malmö' };

/** @type {CoachOperator[]} */
export const COACH_OPERATORS = [
  {
    key: 'bus4you',
    brand: 'Vy bus4you',
    words: ['bus4you', 'bus 4 you', 'bus for you', 'vy bus4you', 'vy express'],
    match: /bus\s*4\s*you/i,
    hubs: [
      CITYTERMINALEN,
      NILS_ERICSON,
      ARLANDA,
      MALMO,
      { id: '740000099', name: 'Västerås Centralstation' },
      { id: '740000133', name: 'Örebro Centralstation' },
      { id: '740010760', name: 'Karlstad busstation' },
      { id: '740098004', name: 'Norrköping' },
      { id: '740098005', name: 'Linköping' },
      { id: '740098032', name: 'Jönköping' },
      { id: '740098553', name: 'Kalmar' },
      { id: '740000044', name: 'Helsingborg Centralstation' },
    ],
  },
  {
    key: 'flixbus',
    brand: 'FlixBus',
    words: ['flixbus', 'flix bus', 'flix'],
    match: /flix\s*bus/i,
    hubs: [
      CITYTERMINALEN,
      NILS_ERICSON,
      ARLANDA,
      MALMO,
      { id: '740098003', name: 'Uppsala' },
      { id: '740000099', name: 'Västerås Centralstation' },
      { id: '740000133', name: 'Örebro Centralstation' },
      { id: '740010760', name: 'Karlstad busstation' },
      { id: '740098004', name: 'Norrköping' },
      { id: '740000044', name: 'Helsingborg Centralstation' },
    ],
  },
  {
    key: 'flygbussarna',
    brand: 'Flygbussarna',
    words: ['flygbussarna', 'flygbuss', 'flygbussen', 'vy flygbussarna'],
    match: /flygbuss/i,
    hubs: [CITYTERMINALEN, ARLANDA, NILS_ERICSON, { id: '740011384', name: 'Skavsta flygplats' }, MALMO],
  },
  {
    key: 'harjedalingen',
    brand: 'Härjedalingen',
    words: ['härjedalingen', 'harjedalingen'],
    match: /härjedalingen/i,
    hubs: [CITYTERMINALEN, { id: '740000491', name: 'Funäsdalen busstation' }],
  },
  {
    key: 'masexpressen',
    brand: 'Masexpressen',
    words: ['masexpressen', 'masexpress'],
    match: /masexpressen/i,
    hubs: [{ id: '740000302', name: 'Mora station' }],
  },
  {
    key: 'snalltaget',
    brand: 'Snälltåget',
    words: ['snälltåget', 'snalltaget', 'snälltåg'],
    match: /snälltåget/i,
    hubs: [MALMO, { id: '740098038', name: 'Lund' }, { id: '740098004', name: 'Norrköping' }],
  },
];

function fold(text) {
  return String(text || '')
    .toLocaleLowerCase('sv-SE')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Bolaget som sökningen gäller ("flixbus", "Bus4You", "flygbussarna"), eller null. */
export function coachOperatorFor(query) {
  const q = fold(query);
  if (q.length < 4) return null;
  return (
    COACH_OPERATORS.find((op) => op.words.some((w) => w === q || (q.length >= 5 && w.startsWith(q)) || q.startsWith(`${w} `))) ||
    null
  );
}

/** Bolagets största hållplatser som sökträffar, med bolaget som ort ("FlixBus stannar här"). */
export function searchCoachOperators(query, limit = 6) {
  const op = coachOperatorFor(query);
  if (!op) return [];
  return op.hubs.slice(0, limit).map((h) => ({ id: h.id, name: h.name, place: `${op.brand} stannar här`, modes: [op.key === 'snalltaget' ? 'Tåg' : 'Buss'] }));
}

/** Är bolaget ett fjärrbussbolag (eller Snälltåget)? Då står bolagets namn på avgångsraden. */
export function isCoachOperator(operator) {
  const o = String(operator || '');
  return COACH_OPERATORS.some((op) => op.match.test(o));
}

/** Bolagets namn som resenären känner det: "FlixBus Sverige AB" → "FlixBus". */
export function coachBrand(operator) {
  const o = String(operator || '');
  const op = COACH_OPERATORS.find((c) => c.match.test(o));
  return op ? op.brand : '';
}
