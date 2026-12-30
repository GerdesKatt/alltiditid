// Flyg från Swedavia (FlightInfo v2 och WaitTime). Rena funktioner som gör om
// Swedavias svar till alltiditids format, så att de går att testa utan nät
// (test/flights.test.mjs). Hämtningen och cachningen finns i functions/api/trafik.js.
//
// Swedavias svar är dokumenterade med PascalCase ("FlightId"), men API:er av den här
// sorten svarar ibland i camelCase. pick() läser båda.

/** Swedavias tio flygplatser, i den ordning de visas, och sedan grannländernas. */
export const AIRPORTS = [
  { iata: 'ARN', name: 'Stockholm Arlanda', short: 'Arlanda', waitTimes: true },
  { iata: 'GOT', name: 'Göteborg Landvetter', short: 'Landvetter', waitTimes: true },
  { iata: 'BMA', name: 'Stockholm Bromma', short: 'Bromma', waitTimes: true },
  { iata: 'MMX', name: 'Malmö Airport', short: 'Malmö', waitTimes: false },
  { iata: 'LLA', name: 'Luleå Airport', short: 'Luleå', waitTimes: false },
  { iata: 'UME', name: 'Umeå Airport', short: 'Umeå', waitTimes: false },
  { iata: 'OSD', name: 'Åre Östersund Airport', short: 'Östersund', waitTimes: false },
  { iata: 'VBY', name: 'Visby Airport', short: 'Visby', waitTimes: false },
  { iata: 'KRN', name: 'Kiruna Airport', short: 'Kiruna', waitTimes: false },
  { iata: 'RNB', name: 'Ronneby Airport', short: 'Ronneby', waitTimes: false },
  // Utanför Swedavia: Avinors öppna flöde (lib/avinor.mjs).
  { iata: 'OSL', name: 'Oslo Gardermoen', short: 'Oslo', waitTimes: false, source: 'avinor' },
  // Små svenska flygplatser utan öppen tavla: flygen hämtas från navet i andra änden av linjen
  // (lib/hubFlights.mjs). more: syns inte i flygplatsraden, nås via "Övriga flygplatser" och sökningen.
  { iata: 'TYF', name: 'Torsby flygplats', short: 'Torsby', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'HFS', name: 'Hagfors Airport', short: 'Hagfors', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'MXX', name: 'Mora flygplats', short: 'Mora', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'EVG', name: 'Härjedalen Airport', short: 'Sveg', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'PJA', name: 'Pajala Airport', short: 'Pajala', waitTimes: false, source: 'hub', hub: 'LLA', more: true },
  { iata: 'SFT', name: 'Skellefteå Airport', short: 'Skellefteå', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'AGH', name: 'Ängelholm Helsingborg Airport', short: 'Ängelholm', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'HAD', name: 'Halmstad City Airport', short: 'Halmstad', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'KLR', name: 'Kalmar Öland Airport', short: 'Kalmar', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'KSD', name: 'Karlstad Airport', short: 'Karlstad', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'SDL', name: 'Sundsvall Timrå Airport', short: 'Sundsvall', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'SCR', name: 'Scandinavian Mountains Airport', short: 'Sälen', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'KRF', name: 'Höga Kusten Airport', short: 'Kramfors', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'OER', name: 'Örnsköldsvik Airport', short: 'Örnsköldsvik', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'GEV', name: 'Gällivare Airport', short: 'Gällivare', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'AJR', name: 'Arvidsjaur Airport', short: 'Arvidsjaur', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'VHM', name: 'Vilhelmina Airport', short: 'Vilhelmina', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'LYC', name: 'Lycksele Airport', short: 'Lycksele', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'HMV', name: 'Hemavan Tärnaby Airport', short: 'Hemavan', waitTimes: false, source: 'hub', hub: 'ARN', more: true },
  { iata: 'VXO', name: 'Växjö Småland Airport', short: 'Växjö', waitTimes: false, source: 'hub', hub: 'BMA', more: true },
  { iata: 'THN', name: 'Trollhättan-Vänersborgs flygplats', short: 'Trollhättan', waitTimes: false, source: 'hub', hub: 'BMA', more: true },
  // Avinors övriga flygplatser (Avinor har 43). more: syns inte i flygplatsraden, nås via sökningen.
  { iata: 'BGO', name: 'Bergen Flesland', short: 'Bergen', waitTimes: false, source: 'avinor', more: true },
  { iata: 'TRD', name: 'Trondheim Værnes', short: 'Trondheim', waitTimes: false, source: 'avinor', more: true },
  { iata: 'SVG', name: 'Stavanger Sola', short: 'Stavanger', waitTimes: false, source: 'avinor', more: true },
  { iata: 'TOS', name: 'Tromsø', short: 'Tromsø', waitTimes: false, source: 'avinor', more: true },
  { iata: 'BOO', name: 'Bodø', short: 'Bodø', waitTimes: false, source: 'avinor', more: true },
  { iata: 'AES', name: 'Ålesund Vigra', short: 'Ålesund', waitTimes: false, source: 'avinor', more: true },
  { iata: 'KRS', name: 'Kristiansand Kjevik', short: 'Kristiansand', waitTimes: false, source: 'avinor', more: true },
  { iata: 'HAU', name: 'Haugesund Karmøy', short: 'Haugesund', waitTimes: false, source: 'avinor', more: true },
  { iata: 'EVE', name: 'Harstad/Narvik Evenes', short: 'Evenes', waitTimes: false, source: 'avinor', more: true },
  { iata: 'MOL', name: 'Molde Årø', short: 'Molde', waitTimes: false, source: 'avinor', more: true },
  { iata: 'KSU', name: 'Kristiansund Kvernberget', short: 'Kristiansund', waitTimes: false, source: 'avinor', more: true },
  { iata: 'ALF', name: 'Alta', short: 'Alta', waitTimes: false, source: 'avinor', more: true },
  { iata: 'KKN', name: 'Kirkenes Høybuktmoen', short: 'Kirkenes', waitTimes: false, source: 'avinor', more: true },
  { iata: 'LYR', name: 'Svalbard Longyear', short: 'Longyearbyen', waitTimes: false, source: 'avinor', more: true },
  { iata: 'BDU', name: 'Bardufoss', short: 'Bardufoss', waitTimes: false, source: 'avinor', more: true },
  { iata: 'ANX', name: 'Andøya', short: 'Andøya', waitTimes: false, source: 'avinor', more: true },
  { iata: 'LKL', name: 'Lakselv Banak', short: 'Lakselv', waitTimes: false, source: 'avinor', more: true },
  { iata: 'HFT', name: 'Hammerfest', short: 'Hammerfest', waitTimes: false, source: 'avinor', more: true },
  { iata: 'HVG', name: 'Honningsvåg Valan', short: 'Honningsvåg', waitTimes: false, source: 'avinor', more: true },
  { iata: 'MEH', name: 'Mehamn', short: 'Mehamn', waitTimes: false, source: 'avinor', more: true },
  { iata: 'BVG', name: 'Berlevåg', short: 'Berlevåg', waitTimes: false, source: 'avinor', more: true },
  { iata: 'BJF', name: 'Båtsfjord', short: 'Båtsfjord', waitTimes: false, source: 'avinor', more: true },
  { iata: 'VDS', name: 'Vadsø', short: 'Vadsø', waitTimes: false, source: 'avinor', more: true },
  { iata: 'VAW', name: 'Vardø Svartnes', short: 'Vardø', waitTimes: false, source: 'avinor', more: true },
  { iata: 'HAA', name: 'Hasvik', short: 'Hasvik', waitTimes: false, source: 'avinor', more: true },
  { iata: 'SOJ', name: 'Sørkjosen', short: 'Sørkjosen', waitTimes: false, source: 'avinor', more: true },
  { iata: 'LKN', name: 'Leknes', short: 'Leknes', waitTimes: false, source: 'avinor', more: true },
  { iata: 'SVJ', name: 'Svolvær Helle', short: 'Svolvær', waitTimes: false, source: 'avinor', more: true },
  { iata: 'SKN', name: 'Stokmarknes Skagen', short: 'Stokmarknes', waitTimes: false, source: 'avinor', more: true },
  { iata: 'RET', name: 'Røst', short: 'Røst', waitTimes: false, source: 'avinor', more: true },
  { iata: 'SSJ', name: 'Sandnessjøen Stokka', short: 'Sandnessjøen', waitTimes: false, source: 'avinor', more: true },
  { iata: 'MQN', name: 'Mo i Rana Røssvoll', short: 'Mo i Rana', waitTimes: false, source: 'avinor', more: true },
  { iata: 'MJF', name: 'Mosjøen Kjærstad', short: 'Mosjøen', waitTimes: false, source: 'avinor', more: true },
  { iata: 'BNN', name: 'Brønnøysund Brønnøy', short: 'Brønnøysund', waitTimes: false, source: 'avinor', more: true },
  { iata: 'RVK', name: 'Rørvik Ryum', short: 'Rørvik', waitTimes: false, source: 'avinor', more: true },
  { iata: 'OSY', name: 'Namsos', short: 'Namsos', waitTimes: false, source: 'avinor', more: true },
  { iata: 'RRS', name: 'Røros', short: 'Røros', waitTimes: false, source: 'avinor', more: true },
  { iata: 'FRO', name: 'Florø', short: 'Florø', waitTimes: false, source: 'avinor', more: true },
  { iata: 'FDE', name: 'Førde Bringeland', short: 'Førde', waitTimes: false, source: 'avinor', more: true },
  { iata: 'SOG', name: 'Sogndal Haukåsen', short: 'Sogndal', waitTimes: false, source: 'avinor', more: true },
  { iata: 'HOV', name: 'Ørsta-Volda Hovden', short: 'Ørsta-Volda', waitTimes: false, source: 'avinor', more: true },
  { iata: 'SDN', name: 'Sandane Anda', short: 'Sandane', waitTimes: false, source: 'avinor', more: true },
];

/**
 * Flygplatsen som en sökning pekar på. Svenska först; Avinors övriga (more) bara när hela
 * namnet eller koden är skrivet, så att "Kristians" inte ger Kristiansand före Kristianstad.
 */
export function airportForQuery(text, extraWords = []) {
  const q = String(text || '').trim().toLowerCase();
  if (q.length < 3) return null;
  const main = AIRPORTS.filter((a) => !a.more).find((a) =>
    [a.short, a.name, a.iata, ...extraWords].some((w) => String(w).toLowerCase().startsWith(q))
  );
  if (main) return main;
  // "Torsby flygplats" och "Mora airport" är orten, vad flygplatsen än heter.
  const town = q.replace(/\s+(flygplats|airport|flyg)$/, '');
  return (
    AIRPORTS.filter((a) => a.more).find((a) =>
      [a.short, a.iata].some((w) => foldSearch(w) === foldSearch(town)) || a.name.toLowerCase() === q || (q.length >= 5 && a.name.toLowerCase().startsWith(q) && q.length >= a.short.length)
    ) || null
  );
}

export function airportByIata(code) {
  const c = String(code || '').toUpperCase();
  return AIRPORTS.find((a) => a.iata === c) || null;
}

export function pick(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (key in obj) return obj[key];
  const camel = key.charAt(0).toLowerCase() + key.slice(1);
  if (camel in obj) return obj[camel];
  const lower = key.toLowerCase();
  for (const k of Object.keys(obj)) if (k.toLowerCase() === lower) return obj[k];
  return undefined;
}

const pad = (n) => String(n).padStart(2, '0');

/** UTC-tid från Swedavia ("2026-11-26T13:05:00Z" eller utan Z) → svensk tid 'YYYY-MM-DDTHH:MM'. */
export function utcToLocal(utc) {
  if (!utc) return '';
  const s = String(utc);
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  if (Number.isNaN(ms)) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Stockholm',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value])
  );
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}`;
}

function localMs(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(local || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
}

/** Datumen (UTC, 'YYYY-MM-DD') som hämtas: i dag och i morgon, alltså minst 24 timmar framåt. */
export function datesToFetch(nowMs) {
  const day = (ms) => {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  };
  // Alltid i dag och i morgon (UTC), så att tavlan visar minst ett dygn framåt: man
  // kollar ofta sitt flyg kvällen före. Swedavia har data långt fram (cirka 90 dagar).
  return [day(nowMs), day(nowMs + 24 * 3600 * 1000)];
}

/** Morgondagens flyg ändras sällan: hämta dem högst en gång i timmen (sekunder). */
export const LATER_DAY_CACHE_SECONDS = 3600;

/** Försening räknas från 5 minuter, som på flygplatsernas egna tavlor ungefär. */
const DELAY_THRESHOLD_MIN = 5;

const DONE_STATUS = new Set(['LAN']);
const CANCELLED_STATUS = new Set(['CAN', 'DEL']);

/** Bagagebandet ur Swedavias Baggage-del, oavsett exakt fältnamn. */
function baggageBelt(f) {
  const b = pick(f, 'Baggage') || pick(f, 'BaggageClaim') || {};
  const v = pick(b, 'BaggageClaimUnit') || pick(b, 'Belt') || pick(b, 'BeltNumber') || pick(f, 'BaggageClaimUnit');
  return v == null ? '' : String(v).trim();
}

/**
 * Ett flyg i alltiditids format. `direction` är 'departures' eller 'arrivals'.
 * Returnerar null för poster som saknar flightnummer eller tid.
 */
export function normalizeFlight(f, direction) {
  const flightId = String(pick(f, 'FlightId') || '').trim();
  const times = pick(f, direction === 'arrivals' ? 'ArrivalTime' : 'DepartureTime') || {};
  const scheduledAt = utcToLocal(pick(times, 'ScheduledUtc'));
  if (!flightId || !scheduledAt) return null;
  const estimatedAt = utcToLocal(pick(times, 'EstimatedUtc'));
  const actualAt = utcToLocal(pick(times, 'ActualUtc'));
  const las = pick(f, 'LocationAndStatus') || {};
  const legStatus = String(pick(las, 'FlightLegStatus') || '').toUpperCase();
  const airline = pick(f, 'AirlineOperator') || {};
  const side = direction === 'arrivals' ? 'DepartureAirport' : 'ArrivalAirport';
  const otherSv = String(pick(f, `${side}Swedish`) || '').trim();
  const otherEn = String(pick(f, `${side}English`) || '').trim();
  const other = otherSv || otherEn;
  const viaList = pick(f, 'ViaDestinations') || [];
  const via = viaList.map((v) => pick(v, 'AirportSwedish') || pick(v, 'AirportEnglish')).filter(Boolean);
  const viaIata = viaList
    .map((v) => String(pick(v, 'AirportIata') || '').trim().toUpperCase())
    .filter(Boolean);
  // Koden ligger i FlightLegIdentifier, inte bredvid ortnamnet (sett i livedata 25 dec 2026: den
  // saknades på alla flyg, så passkontroll och ersättning efter avstånd räknades aldrig). Är koden
  // en mellanlandning gäller den inte slutmålet.
  const legIata = String(pick(pick(f, 'FlightLegIdentifier'), `${side}Iata`) || '').trim().toUpperCase();
  const placeIata = String(pick(f, `${side}Iata`) || '').trim().toUpperCase() || (viaIata.includes(legIata) ? '' : legIata);
  const remarks = (pick(f, 'RemarksSwedish') || [])
    .map((r) => gateWord(String(pick(r, 'Text') || pick(r, 'RemarkText') || '').trim()))
    .filter(Boolean);
  const checkIn = pick(f, 'CheckIn') || {};
  const deskFrom = pick(checkIn, 'CheckInDeskFrom');
  const deskTo = pick(checkIn, 'CheckInDeskTo');

  const statusSv = String(pick(las, 'FlightLegStatusSwedish') || '').trim();
  // Ibland finns ny tid bara i statustexten: "Beräknad 11:40" eller "Ny tid 11:40".
  let textEstimate = '';
  const m = /(?:beräknad|ny tid)\s+(\d{1,2})[:.](\d{2})/i.exec(statusSv);
  // Två olika tider från Swedavia ("Försenad till 12:35" i fälten, "Beräknad 12:45" i texten):
  // fältet gäller, och den motsägande texten visas inte (UX-revisionen, fynd 13).
  const textClock = m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
  const contradicts = Boolean(textClock && estimatedAt && !actualAt && String(estimatedAt).slice(11, 16) !== textClock);
  if (m && !estimatedAt) {
    const hhmm = `${m[1].padStart(2, '0')}:${m[2]}`;
    let day = scheduledAt.slice(0, 10);
    // Samma dag eller nästa: den som ligger närmast planerad tid. "Ny tid 01:10" för ett flyg
    // 17:30 är nästa natt, "Beräknad 20:20" för ett flyg 20:30 är tio minuter tidigt (buggpanelen).
    const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const diff = mins(hhmm) - mins(scheduledAt.slice(11, 16));
    // Försening är vanligare än tidigareläggning: mer än 3 h "tidigt" är i stället nästa dygn
    // (20:00 med "Ny tid 08:30" är nästa morgon, buggpanelen 28 dec 2026).
    const shift = diff < -3 * 60 ? 1 : diff > 20 * 60 ? -1 : 0;
    if (shift) {
      const d = new Date(`${day}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + shift);
      day = d.toISOString().slice(0, 10);
    }
    textEstimate = `${day}T${hhmm}`;
  }
  const expectedAt = actualAt || estimatedAt || textEstimate || scheduledAt;
  const delta = Math.round((localMs(expectedAt) - localMs(scheduledAt)) / 60000);
  const cancelled = CANCELLED_STATUS.has(legStatus);
  // Omdirigerat (Swedavia DIV, "Omdirigerad"): flyget landar på en annan flygplats.
  const diverted = !cancelled && (legStatus === 'DIV' || /omdirigera|diverted/i.test(statusSv));
  const delayed = !cancelled && delta >= DELAY_THRESHOLD_MIN;

  const out = {
    id: `${flightId}|${scheduledAt}`,
    flightId,
    airline: String(pick(airline, 'Name') || '').trim(),
    airlineIata: String(pick(airline, 'IATA') || '').trim(),
    place: other,
    // För filtret: koden och det engelska namnet ("CPH", "Copenhagen").
    placeIata,
    placeEn: otherEn && otherEn !== other ? otherEn : '',
    via,
    viaIata,
    scheduledAt,
    scheduledTime: scheduledAt.slice(11, 16),
    expectedAt: cancelled ? scheduledAt : expectedAt,
    status: cancelled ? 'cancelled' : delayed ? 'delayed' : 'on-time',
    delayMinutes: delayed ? delta : 0,
    newTime: delayed ? expectedAt.slice(11, 16) : '',
    done: Boolean(actualAt) || DONE_STATUS.has(legStatus),
    statusText: contradicts ? '' : statusSv,
    // Swedavias egna engelska texter, så att engelska appen inte hänger på regex-översättning.
    statusTextEn: contradicts ? '' : String(pick(las, 'FlightLegStatusEnglish') || '').trim(),
    gateTextEn: String(pick(las, 'GateActionEnglish') || '').trim(),
    // Bagageband för ankomster (fältnamn enligt Swedavias dokumentation, ej verifierat live).
    belt: direction === 'arrivals' ? baggageBelt(f) : '',
    // "T5" → "5", så att det blir "Terminal 5".
    terminal: String(pick(las, 'Terminal') || '').trim().replace(/^T(?=\w)/i, ''),
    gate: String(pick(las, 'Gate') || '').trim(),
    gateText: gateWord(String(pick(las, 'GateActionSwedish') || '').trim()),
    checkIn:
      deskFrom && deskTo && deskFrom !== deskTo ? `${deskFrom}–${deskTo}` : deskFrom ? String(deskFrom) : '',
    codeshare: (pick(f, 'CodeShareData') || []).map(String).filter((c) => c && c !== flightId),
    remarks,
    ...(diverted ? { diverted: true } : {}),
    domestic: String(pick(f, 'DIIndicator') || '').toUpperCase() === 'D',
  };
  // Tomma fält tas bort, som för avgångarna.
  for (const k of Object.keys(out)) {
    const v = out[k];
    if (v === '' || v === false || (Array.isArray(v) && v.length === 0)) delete out[k];
  }
  if (out.delayMinutes === 0) delete out.delayMinutes;
  return out;
}

/** Swedavia skriver både "Utgång stängd" och "Gate stängd". Appen säger gate överallt. */
export function gateWord(text) {
  return String(text || '').replace(/^Utgång(en)?\b/i, 'Gate').replace(/\butgång(en)?\b/g, 'gate');
}

/**
 * Flygen från ett eller flera svar (ett per datum), sorterade på väntad tid, utan
 * dubbletter och utan dem som gått för mer än `graceMin` minuter sedan.
 */
export function flightBoard(responses, direction, nowLocal, graceMin = 15) {
  const now = localMs(nowLocal);
  const seen = new Set();
  const list = [];
  for (const body of responses) {
    for (const raw of pick(body, 'Flights') || []) {
      const f = normalizeFlight(raw, direction);
      if (!f || seen.has(f.id)) continue;
      seen.add(f.id);
      const t = localMs(f.expectedAt);
      if (!Number.isNaN(now) && t < now - graceMin * 60000) continue;
      list.push(f);
    }
  }
  list.sort((a, b) => a.expectedAt.localeCompare(b.expectedAt) || a.flightId.localeCompare(b.flightId));
  return list;
}

/** Kötiderna i säkerhetskontrollen, kortade och sorterade per terminal. */
export function waitTimes(body) {
  const list = Array.isArray(body) ? body : pick(body, 'WaitTimes') || pick(body, 'Queues') || [];
  return list
    .map((q) => ({
      name: String(pick(q, 'QueueName') || '')
        .replace(/^Security\s+/i, '')
        .replace(/\s*FastTrack$/i, '')
        .trim(),
      terminal: String(pick(q, 'Terminal') || '').trim().replace(/^T(?=\w)/i, ''),
      minutes: Number(pick(q, 'CurrentProjectedWaitTime')),
      fastTrack: Boolean(pick(q, 'IsFastTrack')),
      // Swedavia: Overflow = kön går förbi sensorerna, väntetiden är längre än den som visas.
      ...(pick(q, 'Overflow') === true ? { overflow: true } : {}),
      at: utcToLocal(pick(q, 'CurrentTime')),
    }))
    .filter((q) => q.name && Number.isFinite(q.minutes) && q.minutes >= 0)
    .sort((a, b) => a.name.localeCompare(b.name, 'sv') || Number(a.fastTrack) - Number(b.fastTrack));
}

// Flygplatser som folk ofta söker på med flygplatsens eget namn eller en annan
// stavning än Swedavias. Swedavia ger svenskt och engelskt ortnamn och IATA-kod,
// men inte "Kastrup" eller "Gardermoen". Nyckeln är IATA-koden.
const AIRPORT_ALIASES = {
  CPH: ['Köpenhamn', 'Copenhagen', 'Kastrup'],
  OSL: ['Oslo', 'Gardermoen'],
  TRF: ['Torp', 'Sandefjord'],
  HEL: ['Helsingfors', 'Helsinki', 'Vantaa'],
  KEF: ['Reykjavik', 'Keflavik'],
  LHR: ['London', 'Heathrow'],
  LGW: ['London', 'Gatwick'],
  STN: ['London', 'Stansted'],
  LTN: ['London', 'Luton'],
  LCY: ['London', 'London City'],
  CDG: ['Paris', 'Charles de Gaulle', 'Roissy'],
  ORY: ['Paris', 'Orly'],
  BVA: ['Paris', 'Beauvais'],
  AMS: ['Amsterdam', 'Schiphol'],
  BRU: ['Bryssel', 'Brussels', 'Zaventem'],
  CRL: ['Bryssel', 'Brussels', 'Charleroi'],
  FRA: ['Frankfurt'],
  MUC: ['München', 'Munich', 'Franz Josef Strauss'],
  BER: ['Berlin', 'Brandenburg'],
  HAM: ['Hamburg'],
  DUS: ['Düsseldorf'],
  ZRH: ['Zürich', 'Zurich', 'Kloten'],
  GVA: ['Genève', 'Geneva', 'Cointrin'],
  VIE: ['Wien', 'Vienna', 'Schwechat'],
  WAW: ['Warszawa', 'Warsaw', 'Chopin'],
  GDN: ['Gdansk', 'Lech Walesa'],
  KRK: ['Krakow', 'Balice'],
  PRG: ['Prag', 'Prague', 'Vaclav Havel'],
  BUD: ['Budapest', 'Ferenc Liszt'],
  RIX: ['Riga'],
  TLL: ['Tallinn'],
  VNO: ['Vilnius'],
  DUB: ['Dublin'],
  EDI: ['Edinburgh'],
  MAN: ['Manchester'],
  FCO: ['Rom', 'Rome', 'Fiumicino', 'Leonardo da Vinci'],
  CIA: ['Rom', 'Rome', 'Ciampino'],
  MXP: ['Milano', 'Milan', 'Malpensa'],
  LIN: ['Milano', 'Milan', 'Linate'],
  BGY: ['Milano', 'Milan', 'Bergamo', 'Orio al Serio'],
  VCE: ['Venedig', 'Venice', 'Marco Polo'],
  NCE: ['Nice', 'Nizza', "Côte d'Azur"],
  MAD: ['Madrid', 'Barajas'],
  BCN: ['Barcelona', 'El Prat'],
  AGP: ['Malaga', 'Málaga', 'Costa del Sol'],
  ALC: ['Alicante'],
  PMI: ['Palma', 'Mallorca', 'Son Sant Joan'],
  LPA: ['Las Palmas', 'Gran Canaria'],
  TFS: ['Teneriffa', 'Tenerife', 'Tenerife Sur'],
  LIS: ['Lissabon', 'Lisbon', 'Humberto Delgado'],
  ATH: ['Aten', 'Athens', 'Eleftherios Venizelos'],
  IST: ['Istanbul'],
  SAW: ['Istanbul', 'Sabiha Gökçen'],
  DXB: ['Dubai'],
  DOH: ['Doha', 'Hamad'],
  JFK: ['New York', 'John F Kennedy', 'Kennedy'],
  EWR: ['New York', 'Newark'],
  BKK: ['Bangkok', 'Suvarnabhumi'],
  ARN: ['Stockholm', 'Arlanda'],
  BMA: ['Stockholm', 'Bromma'],
  NYO: ['Stockholm', 'Skavsta', 'Nyköping'],
  VST: ['Stockholm', 'Västerås'],
  GOT: ['Göteborg', 'Gothenburg', 'Landvetter'],
  MMX: ['Malmö', 'Malmo', 'Sturup'],
  LLA: ['Luleå', 'Kallax'],
  UME: ['Umeå'],
  OSD: ['Östersund', 'Åre', 'Frösön'],
  VBY: ['Visby', 'Gotland'],
  KRN: ['Kiruna'],
  RNB: ['Ronneby', 'Blekinge'],
};

/** Gemener utan mellanslag, bindestreck eller accenter: "Köpenhamn" → "kopenhamn". */
export function foldSearch(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/[\s\-'.]+/g, '');
}

const ALIAS_BY_NAME = new Map();
for (const [code, names] of Object.entries(AIRPORT_ALIASES)) {
  for (const n of names) {
    const k = foldSearch(n);
    if (!ALIAS_BY_NAME.has(k)) ALIAS_BY_NAME.set(k, new Set());
    ALIAS_BY_NAME.get(k).add(code);
  }
}

/** Koder för en ort när svaret saknar IATA (äldre cachade svar): "Köpenhamn" → CPH. */
function codesForName(name) {
  return ALIAS_BY_NAME.get(foldSearch(name)) || new Set();
}

/**
 * Om ett flyg matchar det som skrivits i filtret: flightnummer, codeshare, flygbolag,
 * ortnamnet på svenska och engelska, IATA-koden och vanliga flygplatsnamn
 * ("CPH", "Copenhagen", "Kastrup" hittar alla Köpenhamn).
 */
export function flightMatches(f, query) {
  const q = foldSearch(query);
  if (!q) return true;
  const places = [f.place, f.placeEn, ...(f.via || [])].filter(Boolean);
  const codes = new Set([f.placeIata, ...(f.viaIata || [])].filter(Boolean));
  // Kända orter utan kod i svaret får koden från tabellen. Är orten tvetydig
  // ("London") får den alla, så att "Heathrow" inte missar.
  if (!f.placeIata) for (const c of codesForName(f.place)) codes.add(c);
  const hay = [f.flightId, ...(f.codeshare || []), f.airline, f.airlineIata, ...places];
  for (const c of codes) hay.push(c, ...(AIRPORT_ALIASES[c] || []));
  return hay.some((s) => s && foldSearch(s).includes(q));
}

/**
 * Flygplatserna bakom knappen "Övriga flygplatser" (de med more), i bokstavsordning och
 * filtrerade på det man skriver: stad, flygplatsnamn eller kod, utan hänsyn till ø/å.
 */
export function otherAirports(query = '') {
  const q = foldSearch(query);
  return AIRPORTS.filter((a) => a.more)
    .filter((a) => !q || [a.short, a.name, a.iata].some((w) => foldSearch(w).includes(q)))
    .sort((a, b) => a.short.localeCompare(b.short, 'nb'));
}

/**
 * Rubrik när tavlan går över till en ny dag: "I morgon, fredag 4 december". Tom för i dag.
 * `day` och `today` är 'YYYY-MM-DD' i svensk tid.
 */
export function dayHeading(day, today, lang = 'sv') {
  if (!day || !today || day <= today) return '';
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  const en = lang === 'en';
  const text = date.toLocaleDateString(en ? 'en-GB' : 'sv-SE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const tomorrow = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) + 1, 12)).toISOString().slice(0, 10);
  if (day === tomorrow) return en ? `Tomorrow, ${text}` : `I morgon, ${text}`;
  return en ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

/** Så många dagar framåt (efter i dag) som tavlan går att växla till. */
export const FLIGHT_DAYS_AHEAD = 6;

function plusDays(day, n) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

/** Dagarna i dagväljaren, 'YYYY-MM-DD' i svensk tid: i dag och FLIGHT_DAYS_AHEAD dagar till. */
export function flightDays(today, ahead = FLIGHT_DAYS_AHEAD) {
  return Array.from({ length: ahead + 1 }, (_, i) => plusDays(today, i));
}

/**
 * En vald kommande dag, om den går att visa: efter i dag och högst FLIGHT_DAYS_AHEAD dagar
 * fram. Annars null (då visas den vanliga tavlan för i dag och i morgon).
 */
export function futureFlightDay(date, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || !today) return null;
  if (date <= today || date > plusDays(today, FLIGHT_DAYS_AHEAD)) return null;
  return date;
}

/** UTC-datumen som täcker en svensk dag: dagen före (för timmarna efter midnatt) och dagen. */
export function utcDatesForDay(date) {
  return [plusDays(date, -1), date];
}

/** Flygen den svenska dagen `date`, efter tidtabellstiden, sorterade. */
export function flightsOnDay(flights, date) {
  return flights.filter((f) => (f.scheduledAt || f.expectedAt || '').slice(0, 10) === date);
}

/** Kort dagnamn för dagväljaren: "I dag", "I morgon", "Lör 5". */
export function dayChip(day, today, lang = 'sv') {
  const en = lang === 'en';
  if (day === today) return en ? 'Today' : 'I dag';
  if (day === plusDays(today, 1)) return en ? 'Tomorrow' : 'I morgon';
  const [y, m, d] = day.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(en ? 'en-GB' : 'sv-SE', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${d}`;
}
