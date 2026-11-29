// Utlandsfärjor till och från Finland och Åland: fartygsanlöp i finska hamnar ur Fintrafiks
// öppna Digitraffic (Portnet). Gratis, CC BY 4.0, ingen nyckel. Källan ska anges som
// "Källa: Fintraffic / digitraffic.fi, licens CC 4.0 BY".
//
// Ett anlöp har hamnen, förra och nästa hamn (UN/LOCODE) och beräknad och faktisk tid för
// ankomst och avgång (eta/ata, etd/atd, UTC). Någon publicerad tidtabell finns inte i datan:
// eta/etd är rederiets senaste besked, ata/atd när fartyget faktiskt kom och gick.
//
// Hamnarna får id "uf:<LOCODE>" så att de inte blandas ihop med Trafiklabs hållplatser.
// Port call v1 slutar uppdateras 1.1.2027 och v2 (/api/port-call/v2/visits) tar över, därför
// läser vi båda formaten.

export const SEA_PREFIX = 'uf:';

export const DIGITRAFFIC_PORT_CALLS = 'https://meri.digitraffic.fi/api/port-call/v1/port-calls';
export const DIGITRAFFIC_VISITS = 'https://meri.digitraffic.fi/api/port-call/v2/visits';
export const DIGITRAFFIC_CREDIT = 'Källa: Fintraffic / digitraffic.fi, licens CC 4.0 BY';

/** Finska och åländska hamnar med färjor till Sverige, Estland och Tyskland. */
export const SEA_PORTS = [
  { locode: 'FIHEL', name: 'Helsingfors', en: 'Helsinki', words: ['helsingfors', 'helsinki', 'finlandsbat', 'finlandsfarja', 'silja', 'tallink', 'finnlines'] },
  { locode: 'FITKU', name: 'Åbo', en: 'Turku', words: ['abo', 'turku', 'finlandsbat', 'finlandsfarja', 'viking line', 'silja'] },
  { locode: 'FIMHQ', name: 'Mariehamn', en: 'Mariehamn', words: ['mariehamn', 'maarianhamina', 'aland', 'alandsfarja', 'alandsbat', 'viking line', 'birka'] },
  { locode: 'FINLI', name: 'Nådendal', en: 'Naantali', words: ['nadendal', 'naantali', 'finnlines', 'kapellskar finland'] },
  { locode: 'FIVAA', name: 'Vasa', en: 'Vaasa', words: ['vasa', 'vaasa', 'wasaline', 'holmsund', 'umea finland'] },
];

/** Hamnnamn på svenska för de koder som syns i färjetrafiken. Okänd kod visas som den är. */
const PORT_NAMES = {
  SESTO: 'Stockholm',
  SEKPS: 'Kapellskär',
  SEUME: 'Umeå',
  SEOSK: 'Oskarshamn',
  SEMMA: 'Malmö',
  FIHEL: 'Helsingfors',
  FITKU: 'Åbo',
  FIMHQ: 'Mariehamn',
  FINLI: 'Nådendal',
  FIVAA: 'Vasa',
  EETLL: 'Tallinn',
  DETRV: 'Travemünde',
  DEROS: 'Rostock',
  LVRIX: 'Riga',
  PLGDY: 'Gdynia',
};

export function portName(locode) {
  const code = String(locode || '').trim().toUpperCase();
  return PORT_NAMES[code] || code;
}

/** Rederiet efter fartygets namn. Tomt om vi inte känner igen det. */
const OPERATORS = [
  [/^viking\b|^gabriella$|^amorella$|^rosella$/i, 'Viking Line'],
  [/^silja\b|^baltic (queen|princess)$|^galaxy$|^megastar$|^mystar$|^star$|^victoria i$/i, 'Tallink Silja'],
  [/^finn(star|lady|maid|swan|sirius|canopus)$/i, 'Finnlines'],
  [/^finlandia$|^eckerö$|^eckero$/i, 'Eckerö'],
  [/^wasa express$|^aurora botnia$/i, 'Wasaline'],
  [/^birka\b/i, 'Birka'],
];

export function operatorFor(vesselName) {
  const name = String(vesselName || '').trim();
  for (const [re, op] of OPERATORS) if (re.test(name)) return op;
  return '';
}

/** Passagerarfartyg? v1 har vesselTypeCode 20 för färjor (ro-pax), v2 saknar säker typ. */
function isPassengerShip(call) {
  if (call.vesselTypeCode != null) return Number(call.vesselTypeCode) === 20;
  return Boolean(operatorFor(call.vesselName));
}

function fold(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function seaPortByLocode(locode) {
  const code = String(locode || '').toUpperCase();
  return SEA_PORTS.find((p) => p.locode === code) || null;
}

/** Hamnar som matchar sökningen på namn eller rederi ("Helsingfors", "Viking Line", "Åland"). */
export function searchSeaPorts(query, limit = 2) {
  const q = fold(query);
  if (q.length < 3) return [];
  const scored = [];
  for (const p of SEA_PORTS) {
    const names = [p.name, p.en].map(fold);
    const words = p.words.map(fold);
    const score = names.some((n) => n.startsWith(q)) ? 0 : words.some((w) => w.startsWith(q) || (q.length >= 5 && q.startsWith(w))) ? 1 : -1;
    if (score >= 0) scored.push({ score, p });
  }
  return scored
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(({ p }) => ({
      id: `${SEA_PREFIX}${p.locode}`,
      name: `${p.name} färjeterminal`,
      place: p.locode === 'FIMHQ' ? 'Åland' : 'Finland',
      modes: ['Färja'],
    }));
}

/**
 * Anlöpen i ett gemensamt format, oavsett om de kommer från v1 eller v2.
 * @returns {{ id: string, port: string, vesselName: string, prev: string, next: string, eta: string, ata: string, etd: string, atd: string, passenger: boolean, cancelled: boolean }[]}
 */
export function normalizeCalls(data) {
  const out = [];
  if (data && Array.isArray(data.portCalls)) {
    for (const c of data.portCalls) {
      if (!c) continue;
      const area = (Array.isArray(c.portAreaDetails) ? c.portAreaDetails : [])[0] || {};
      out.push({
        id: String(c.portCallId ?? ''),
        port: String(c.portToVisit || ''),
        vesselName: String(c.vesselName || '').trim(),
        prev: String(c.prevPort || ''),
        next: String(c.nextPort || ''),
        eta: area.eta || '',
        ata: area.ata || '',
        etd: area.etd || '',
        atd: area.atd || '',
        passenger: isPassengerShip(c),
        cancelled: false,
      });
    }
  } else if (Array.isArray(data)) {
    for (const v of data) {
      if (!v) continue;
      out.push({
        id: String(v.visitId ?? ''),
        port: String(v.portOfCall || ''),
        vesselName: String(v.vesselName || '').trim(),
        prev: String(v.previousPortOfCall || ''),
        next: String(v.nextPortOfCall || ''),
        eta: v.eta || '',
        ata: v.ata || '',
        etd: v.etd || '',
        atd: v.atd || '',
        passenger: isPassengerShip(v),
        cancelled: /cancel/i.test(String(v.status || '')),
      });
    }
  }
  return out;
}

function titleCase(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (m, sep, ch) => sep + ch.toUpperCase());
}

/**
 * Tavlan för en hamn: avgångar eller ankomster de närmaste 24 timmarna, bara passagerarfärjor.
 * @param {object} data Svaret från Digitraffic (v1-objekt eller v2-lista).
 * @param {string} locode Hamnen, t.ex. "FIHEL".
 * @param {'departures'|'arrivals'} direction
 * @param {number} nowMs
 * @param {(iso: string) => string} toLocal ISO-tid till 'YYYY-MM-DDTHH:MM' svensk tid.
 */
export function seaBoard(data, locode, direction, nowMs, toLocal) {
  const port = String(locode || '').toUpperCase();
  const arrivals = direction === 'arrivals';
  const rows = [];
  const seen = new Set();
  for (const c of normalizeCalls(data)) {
    if (!c.passenger || (c.port && c.port.toUpperCase() !== port)) continue;
    const planned = arrivals ? c.eta : c.etd;
    const actual = arrivals ? c.ata : c.atd;
    const plannedMs = Date.parse(planned);
    const actualMs = actual ? Date.parse(actual) : NaN;
    const atMs = Number.isNaN(actualMs) ? plannedMs : actualMs;
    if (Number.isNaN(atMs)) continue;
    // Redan avgången/framme för mer än två minuter sedan, eller längre bort än ett dygn.
    if (atMs < nowMs - 2 * 60 * 1000 || plannedMs > nowMs + 24 * 60 * 60 * 1000) continue;
    // Väntat men inte framme fast tiden passerat för länge sedan: gammalt besked.
    if (Number.isNaN(actualMs) && plannedMs < nowMs - 3 * 60 * 60 * 1000) continue;
    const other = arrivals ? c.prev : c.next;
    if (!other || other.toUpperCase() === port) continue;
    const key = `${c.vesselName}|${planned}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const plannedLocal = toLocal(new Date(plannedMs).toISOString());
    const atLocal = toLocal(new Date(atMs).toISOString());
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(atLocal)) continue;
    const delay = Number.isNaN(actualMs) ? 0 : Math.round((actualMs - plannedMs) / 60000);
    const operator = operatorFor(c.vesselName);
    // Viking Line och Tallink Silja från Helsingfors och Åbo stannar i Mariehamn på väg till
    // Stockholm, men nästa hamn i datan är bara Mariehamn.
    const viaAland = other.toUpperCase() === 'FIMHQ' && (port === 'FIHEL' || port === 'FITKU') && (operator === 'Viking Line' || operator === 'Tallink Silja');
    const ship = `M/S ${titleCase(c.vesselName)}`;
    const done = !Number.isNaN(actualMs);
    const info = [ship];
    if (done) info.push(arrivals ? 'Har lagt till' : 'Har lagt ut');
    rows.push({
      id: `uf-${c.id || key}`,
      line: `${operator || 'Färja'} BÅT`,
      operator: operator || 'Färja',
      destination: viaAland ? 'Stockholm' : portName(other),
      scheduledTime: plannedLocal.slice(11),
      newTime: delay >= 3 ? atLocal.slice(11) : '',
      estimatedTime: atLocal.slice(11),
      expectedAt: atLocal,
      delayMinutes: delay > 0 ? delay : 0,
      status: c.cancelled ? 'cancelled' : delay >= 3 ? 'delayed' : 'on-time',
      hasRealtime: true,
      track: '',
      deviation: info.join(' • '),
      viaStops: viaAland ? ['Mariehamn'] : [],
      directionType: arrivals ? 'arrivals' : 'departures',
      transportMode: 'ferry',
    });
  }
  return rows.sort((x, y) => x.expectedAt.localeCompare(y.expectedAt)).slice(0, 30);
}
