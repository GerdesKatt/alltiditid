// Små flygplatser utan egen öppen tavla (Jonairs linjer): Torsby, Hagfors, Mora, Sveg och Pajala.
//
// Flygplatserna delar inte sina tider som öppna data, men varje linje går till en av Swedavias
// flygplatser (navet: Arlanda eller Luleå). Där finns samma flyg live: tid, försening, inställt
// och gate. Tavlan för Torsby byggs därför av Arlandas tavla åt andra hållet, och tiden i Torsby
// kommer ur flygplatsens egen tidtabell. Rena funktioner (test/hubflights.test.mjs); hämtningen
// finns i functions/api/trafik.js.
//
// Flygen kommer alltid från navet. Går inget flyg enligt Arlanda visas inget, så uppehåll och
// helger behöver inte stå här. Tidtabellen används bara för klockslaget i den lilla orten:
//   'timetable'  navets tid är samma som i tidtabellen, alltså gäller tidtabellen
//   'estimated'  navets tid är en annan (ändrad tidtabell): tiden räknas med samma flygtid
//   'hub'        tidtabell saknas: bara navets tid är känd, och tavlan säger det
import { foldSearch } from './flights.mjs';
import { localMinus } from './gateTime.mjs';

/** Flygbolagets bokning, öppen vardagar (enligt Dalaflyget, dec 2026). */
export const HUB_AIRLINE = { name: 'Jonair', phone: '090-121 200' };

/**
 * Tidtabellerna, kontrollerade 25 dec 2026. [flightnummer, tid i orten, tid på navet].
 * from: från orten till navet. to: från navet till orten.
 * Hagfors och Sveg: flygplatserna har ingen tidtabell med klockslag på sina sidor.
 */
const LINES = {
  TYF: {
    source: 'https://torsbyflygplats.se/torsbyflygplats/torsbyflygplats/tidtabell.4.5ab966ab193901545fff61a.html',
    via: 'Hagfors',
    from: [[51, '06:05', '07:30'], [53, '16:30', '17:50']],
    to: [[52, '10:40', '09:15'], [54, '19:50', '18:30']],
  },
  // Flygen Torsby–Arlanda mellanlandar i Hagfors (Torsbys tidtabell), men Arlanda skriver bara Torsby.
  HFS: { sameFlightsAs: 'TYF', from: [], to: [] },
  MXX: {
    source: 'https://www.dalaflyget.se/mora/tidtabeller-inrikes/',
    from: [[31, '07:30', '08:15'], [33, '17:40', '18:25'], [37, '14:40', '15:25']],
    to: [[32, '09:40', '08:55'], [34, '19:40', '18:55'], [38, '16:40', '15:55']],
  },
  EVG: { from: [], to: [] },
  PJA: {
    source: 'https://www.pajala.se/pajala-airport/tidtabell/',
    from: [[11, '05:30', '06:05'], [13, '17:30', '18:05'], [15, '17:00', '17:35']],
    to: [[12, '07:00', '06:25'], [12, '10:45', '10:10'], [14, '19:00', '18:25'], [16, '19:05', '18:30']],
  },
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

/** Tiden i orten för ett flyg, ur tidtabellen eller räknad från navets tid. Null när den inte går att veta. */
function localTime(airport, direction, f) {
  const number = Number(/(\d+)\D*$/.exec(f.flightId)?.[1]);
  const rows = LINES[airport.iata][direction === 'arrivals' ? 'to' : 'from'].filter(([n]) => n === number);
  if (!rows.length) return null;
  const same = rows.find(([, , hub]) => hub === f.scheduledTime);
  const [, small, hub] = same || rows[0];
  return { at: localMinus(f.scheduledAt, minutes(hub) - minutes(small)), kind: same ? 'timetable' : 'estimated' };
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
    const ends = foldSearch(f.place) === foldSearch(airport.short) || f.placeIata === airport.iata;
    const via = ends ? f.via || (LINES[airport.iata].via ? [LINES[airport.iata].via] : []) : [];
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
