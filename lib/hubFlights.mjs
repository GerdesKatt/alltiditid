// Små flygplatser utan egen öppen tavla: Jonairs, populAirs, Nyxairs och SAS linjer i landet.
//
// Flygplatserna delar inte sina tider som öppna data, men linjerna går till en av Swedavias
// flygplatser (navet: Arlanda, Bromma eller Luleå). Där finns samma flyg live: tid, försening,
// inställt och gate. Tavlan för Torsby byggs därför av Arlandas tavla åt andra hållet. Flyg som
// inte går till navet (charter, utrikes) syns inte, och tavlan säger det. Rena funktioner
// (test/hubflights.test.mjs); hämtningen finns i functions/api/trafik.js.
//
// Flygen kommer alltid från navet. Går inget flyg enligt Arlanda visas inget, så uppehåll och
// helger behöver inte stå här. Klockslaget i den lilla orten är något av:
//   'timetable'  navets tid är samma som i flygplatsens tidtabell, alltså gäller tidtabellen
//   'estimated'  räknat från navets tid med linjens flygtid
//   'hub'        flygtiden är inte känd: bara navets tid visas
import { foldSearch } from './flights.mjs';
import { localMinus } from './gateTime.mjs';

/** Flygbolagens telefon, från Dalaflygets och populAirs egna sidor (dec 2026). */
const AIRLINE_PHONES = { JON: '090-121 200', HP: '0770-790 700' };

export function airlinePhone(airlineIata) {
  return AIRLINE_PHONES[airlineIata] || '';
}

/**
 * Svenska flygplatser utan både öppen tavla och flyg till Swedavia: länk till deras egen sida.
 * Bara adresser som är kontrollerade (25 dec 2026).
 */
export const LINK_AIRPORTS = [
  { iata: 'BLE', short: 'Borlänge', url: 'https://www.dalaairport.se/tidtabell-charter/' },
  { iata: 'JKG', short: 'Jönköping', url: 'https://www.jonkopingairport.se/' },
  { iata: 'LPI', short: 'Linköping', url: 'https://linkopingcityairport.se/' },
  { iata: 'NRK', short: 'Norrköping', url: 'https://www.norrkopingairport.se/' },
  { iata: 'NYO', short: 'Skavsta', url: 'https://www.skavsta.se/en/flight-information/departures-and-arrivals/' },
  { iata: 'VST', short: 'Västerås', url: 'https://vasterasairport.se/flygresan/tidtabeller.html' },
  { iata: 'ORB', short: 'Örebro', url: 'https://orebroairport.se/orebro-airport' },
];

export function linkAirports(query = '') {
  const q = foldSearch(query);
  return LINK_AIRPORTS.filter((a) => !q || foldSearch(a.short).includes(q) || foldSearch(a.iata).includes(q));
}

/**
 * Linjerna, kontrollerade 25 dec 2026.
 * from: från orten till navet, to: från navet till orten, [flightnummer, tid i orten, tid på navet].
 * source: flygplatsens egen tidtabell, som raderna kommer från.
 * minutes: linjens flygtid enligt tidtabell, utan (direct) och med (via) mellanlandning, för flyg
 * utan egen rad. Kollad mot vändtiden: planet är tillbaka på Arlanda två flygtider plus en halvtimme senare.
 */
const LINES = {
  TYF: {
    source: 'https://torsbyflygplats.se/torsbyflygplats/torsbyflygplats/tidtabell.4.5ab966ab193901545fff61a.html',
    via: 'Hagfors',
    from: [[51, '06:05', '07:30'], [53, '16:30', '17:50']],
    to: [[52, '10:40', '09:15'], [54, '19:50', '18:30']],
  },
  // Flygen Torsby–Arlanda mellanlandar i Hagfors (Torsbys tidtabell), men Arlanda skriver bara Torsby.
  // Hagfors, Sveg och Karlstad: ingen tidtabell med klockslag hittad.
  HFS: { sameFlightsAs: 'TYF' },
  EVG: {},
  KSD: {},
  MXX: {
    source: 'https://www.dalaflyget.se/mora/tidtabeller-inrikes/',
    from: [[31, '07:30', '08:15'], [33, '17:40', '18:25'], [37, '14:40', '15:25']],
    to: [[32, '09:40', '08:55'], [34, '19:40', '18:55'], [38, '16:40', '15:55']],
  },
  PJA: {
    source: 'https://www.pajala.se/pajala-airport/tidtabell/',
    from: [[11, '05:30', '06:05'], [13, '17:30', '18:05'], [15, '17:00', '17:35']],
    to: [[12, '07:00', '06:25'], [12, '10:45', '10:10'], [14, '19:00', '18:25'], [16, '19:05', '18:30']],
  },
  SFT: { minutes: { direct: 70 } },
  AGH: { minutes: { direct: 80 } },
  HAD: { minutes: { direct: 80 } },
  KLR: { minutes: { direct: 65 } },
  SDL: {
    source: 'https://www.sdlairport.se/destinationer/tidtabell.html',
    from: [[2047, '06:15', '07:20']],
    minutes: { direct: 65 },
  },
  SCR: {
    source: 'https://scandinavianmountains.se/en/passengers/destination-schedule/',
    to: [[2277, '11:10', '10:00']],
    minutes: { direct: 70 },
  },
  KRF: { minutes: { direct: 65 } },
  OER: { minutes: { direct: 70 } },
  // Från Gällivare mellanlandar vissa flyg i Kramfors utan att Arlanda skriver det (2 h eller
  // 2 h 45 min): avgången går inte att räkna ut, bara ankomsten.
  GEV: { to: [[742, '12:40', '10:40'], [744, '19:20', '17:10']] },
  AJR: { minutes: { direct: 100, via: 150 } },
  VHM: { minutes: { direct: 90, via: 130 } },
  LYC: {
    source: 'https://www.lyckseleairport.se/boka/tidtabell/',
    from: [[421, '06:45', '08:15'], [753, '16:45', '18:15'], [423, '16:40', '18:05']],
    to: [[752, '10:20', '08:50'], [424, '20:15', '18:45']],
    minutes: { direct: 90 },
  },
  HMV: {
    source: 'https://www.hemavantarnabyairport.se/wp-content/uploads/2026/08/Tidtabell-26-Okt-20-Dec-2026.pdf',
    // Tidtabellen gäller hit; efter det räknas tiderna men kallas inte tidtabell (buggpanelen 28 dec 2026).
    until: '2026-12-20',
    from: [[753, '15:45', '18:15'], [763, '14:10', '16:00']],
    to: [[752, '11:20', '08:50'], [762, '12:40', '10:50']],
    minutes: { direct: 110, via: 150 },
  },
  VXO: { minutes: { direct: 60 } },
  THN: { minutes: { direct: 60 } },
};

/** Flygplatsens egen sida med tidtabellen, eller tomt när den saknar klockslag. */
export function timetableSource(iata) {
  return (LINES[iata] && LINES[iata].source) || '';
}

/** Om ett flyg på navets tavla går till, från eller via flygplatsen. */
export function servesAirport(airport, f) {
  const line = LINES[airport.iata];
  if (!line || !f) return false;
  const codes = [f.placeIata, ...(f.viaIata || [])].filter(Boolean);
  const names = [f.place, f.placeEn, ...(f.via || [])].filter(Boolean).map(foldSearch);
  const is = (iata, short) => codes.includes(iata) || names.includes(foldSearch(short));
  if (is(airport.iata, airport.short)) return true;
  return line.sameFlightsAs === 'TYF' && f.airlineIata === 'JON' && is('TYF', 'Torsby');
}

const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Om flyget slutar (eller börjar) i orten, i stället för att bara mellanlanda där. */
function endsAt(airport, f) {
  return f.placeIata === airport.iata || foldSearch(f.place) === foldSearch(airport.short);
}

/** Tiden i orten för ett flyg, ur tidtabellen eller räknad från navets tid. Null när den inte går att veta. */
function localTime(airport, direction, f) {
  const line = LINES[airport.iata];
  const number = Number(/(\d+)\D*$/.exec(f.flightId)?.[1]);
  const rows = (line[direction === 'arrivals' ? 'to' : 'from'] || []).filter(([n]) => n === number);
  const same = rows.find(([, , hub]) => hub === f.scheduledTime);
  const [, small, hub] = same || rows[0] || [];
  let span = small ? minutes(hub) - minutes(small) : 0;
  if (!small && line.minutes) {
    const stops = (f.via || []).length;
    // Mellanlandar flyget här är det första sträckan från navet, om det bara är ett stopp.
    const flown = endsAt(airport, f) ? (stops ? line.minutes.via : line.minutes.direct) : stops === 1 ? line.minutes.direct : 0;
    span = (flown || 0) * (direction === 'arrivals' ? -1 : 1);
  }
  if (!span) return null;
  const valid = line.source && !(line.until && String(f.scheduledAt).slice(0, 10) > line.until);
  return { at: localMinus(f.scheduledAt, span), kind: same && valid ? 'timetable' : 'estimated' };
}

/**
 * Tavlan för en liten flygplats. `flights` är navets flyg åt andra hållet (ankomster till
 * Arlanda blir avgångar från Torsby), i appens format.
 */
export function hubBoard(airport, hub, direction, flights, nowLocal, graceMin = 15) {
  const arrivals = direction === 'arrivals';
  const list = [];
  for (const f of flights || []) {
    if (!servesAirport(airport, f)) continue;
    const local = localTime(airport, direction, f);
    const at = local ? local.at : f.scheduledAt;
    const late = f.delayMinutes || 0;
    // När raden försvinner: en kvart efter tiden i orten, förseningen inräknad. Utan känd tid
    // gäller navets: planet har landat där, eller lyfte därifrån för mer än en och en halv timme sedan.
    const gone = localMinus(local ? local.at : f.scheduledAt, -(late + graceMin + (!local && arrivals ? 75 : 0)));
    if (nowLocal && gone < nowLocal) continue;
    const via = endsAt(airport, f) ? f.via || (LINES[airport.iata].via ? [LINES[airport.iata].via] : []) : [];
    list.push({
      id: f.id,
      flightId: f.flightId,
      airline: f.airline,
      airlineIata: f.airlineIata,
      place: hub.short,
      placeIata: hub.iata,
      ...(via.length ? { via } : {}),
      scheduledAt: at,
      scheduledTime: at.slice(11, 16),
      expectedAt: at,
      status: f.status === 'cancelled' ? 'cancelled' : 'on-time',
      ...(f.done && !arrivals ? { done: true } : {}),
      domestic: true,
      planned: local ? local.kind : 'hub',
      hub: {
        name: hub.short,
        scheduledTime: f.scheduledTime,
        time: f.expectedAt.slice(11, 16),
        ...(late ? { delayMinutes: late } : {}),
        ...(f.done ? { done: true } : {}),
        ...(f.terminal ? { terminal: f.terminal } : {}),
        ...(f.gate ? { gate: f.gate } : {}),
      },
    });
  }
  return list.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.flightId.localeCompare(b.flightId));
}
