// Utlandsfärjorna från svenska hamnar: Stadsgården, Värtahamnen, Kapellskär och Grisslehamn.
//
// Rederierna finns inte i den svenska trafikdatan (GTFS Sverige) och svenska hamnar har ingen
// öppen realtid. Tiderna här är därför rederiernas egna tidtabeller, avskrivna för hand
// (källorna står vid varje rutt). .github/workflows/farjetider.yml läser rederiernas
// tidtabellssidor varje dag och öppnar ett ärende med etiketten "farjetider" när något ändrats.
//
// Förseningar: när fartyget har lämnat en finsk eller åländsk hamn på väg hit (Fintraffic /
// Digitraffic, samma källa som lib/seaFerries.mjs) räknas förseningen därifrån. En avgång från
// Sverige får en varning om samma rutts fartyg väntas in sent samma dag.
//
// Alla tider i SAILINGS är svensk tid. rt.fi är finsk/åländsk lokal tid (en timme mer).

import { portName } from './seaFerries.mjs';

export const SWEDISH_PORT_PREFIX = 'sf:';

/** Svenska hamnar med färjor till Finland, Åland och Estland. */
export const SWEDISH_PORTS = [
  {
    code: 'STADSGARDEN',
    name: 'Stadsgården',
    place: 'Stockholm',
    operators: 'Viking Line, Birka',
    words: ['stadsgarden', 'viking line', 'vikingline', 'birka', 'finlandsbat', 'finlandsfarja', 'alandsbat', 'alandsfarja', 'gabriella', 'cinderella', 'viking grace', 'viking glory'],
  },
  {
    code: 'VARTAHAMNEN',
    name: 'Värtahamnen',
    place: 'Stockholm',
    operators: 'Tallink Silja',
    words: ['vartahamnen', 'vartan', 'silja', 'tallink', 'finlandsbat', 'finlandsfarja', 'estlandsfarja', 'tallinn', 'baltic queen', 'baltic princess'],
  },
  {
    code: 'KAPELLSKAR',
    name: 'Kapellskär',
    place: 'Norrtälje',
    operators: 'Finnlines',
    words: ['kapellskar', 'finnlines', 'finnsirius', 'finncanopus'],
  },
  {
    code: 'GRISSLEHAMN',
    name: 'Grisslehamn',
    place: 'Norrtälje',
    operators: 'Eckerö Linjen',
    words: ['grisslehamn', 'eckero', 'eckero linjen', 'eckerolinjen'],
  },
];

/** Sidorna som tiderna kommer från (samma som bevakningen läser). */
export const TIMETABLE_SOURCES = {
  'Viking Line': 'https://www.vikingline.se/tidtabeller-anslutningar/tidtabeller/',
  Birka: 'https://www.vikingline.se/tidtabeller-anslutningar/tidtabeller/birka-gotland/',
  'Tallink Silja': 'https://www.tallink.com/timetables',
  Finnlines: 'https://www.finnlines.com/routes/naantali-kapellskar/',
  'Eckerö Linjen': 'https://www.eckerolinjen.se/turlista',
};

/** Dag då tidtabellerna senast stämdes av mot rederiernas sidor. */
export const TIMETABLES_CHECKED = '2026-12-29';

/*
 * En avgång eller ankomst som återkommer.
 *  route: rutten (avgång och ankomst på samma rutt hör ihop för förseningsvarningen)
 *  dir: 'dep' från hamnen, 'arr' till hamnen. other: hamnen i andra änden. via: anlöp på vägen.
 *  days: ISO-veckodagar (1 = måndag); utelämnat = dagligen.
 *  every: { anchor, n } = var n:e dag räknat från anchor.
 *  from/until: giltighet (båda inklusive). skip: datum eller intervall "a..b" utan tur.
 *  times: { datum: 'HH:MM' } avvikande tid. ship: fartyget, shipBy: växlande fartyg (anchor = ships[0]).
 *  ships: fartygen som kan gå turen (för matchning mot Digitraffic).
 *  rt: { locode, fi, dayOffset } senaste hamnen i Finland/på Åland som Digitraffic täcker, och
 *      tidtabellens avgångstid där (lokal tid), dayOffset -1 = kvällen före ankomsten.
 */
export const SAILINGS = [
  // --- Viking Line Stockholm–Mariehamn–Helsingfors (vikingline.se, tidtabell 1/10 2026–21/6 2027) ---
  ...helsinkiSailings(),

  // --- Viking Line Stockholm–Åland–Åbo (vikingline.se, Viking Grace morgon, Viking Glory kväll) ---
  {
    route: 'vl-abo-grace', operator: 'Viking Line', port: 'STADSGARDEN', dir: 'dep', time: '07:45', other: 'Åbo', via: ['Mariehamn'],
    ship: 'Viking Grace', ships: ['Viking Grace'],
    skip: ['2026-12-24..2026-12-25', '2027-03-16..2027-03-18'],
  },
  {
    route: 'vl-abo-glory', operator: 'Viking Line', port: 'STADSGARDEN', dir: 'dep', time: '20:00', other: 'Åbo', via: ['Långnäs'],
    ship: 'Viking Glory', ships: ['Viking Glory', 'Gabriella'], shipFrom: { '2027-01-27': 'Gabriella', '2027-02-18': 'Viking Glory' },
    skip: ['2026-12-24..2026-12-25'],
  },
  {
    route: 'vl-abo-grace', operator: 'Viking Line', port: 'STADSGARDEN', dir: 'arr', time: '06:30', other: 'Åbo', via: ['Långnäs'],
    ship: 'Viking Grace', ships: ['Viking Grace'], rt: { locode: 'FITKU', fi: '20:55', dayOffset: -1 },
    skip: ['2026-12-24..2026-12-25', '2027-03-16..2027-03-18'],
  },
  {
    route: 'vl-abo-glory', operator: 'Viking Line', port: 'STADSGARDEN', dir: 'arr', time: '18:55', other: 'Åbo', via: ['Mariehamn'],
    ship: 'Viking Glory', ships: ['Viking Glory', 'Gabriella'], shipFrom: { '2027-01-28': 'Gabriella', '2027-02-18': 'Viking Glory' },
    rt: { locode: 'FIMHQ', fi: '14:25', dayOffset: 0 },
    skip: ['2026-12-24..2026-12-25'],
  },

  // --- Birka Gotland Stockholm–Mariehamn (vikingline.se/birka-gotland) ---
  {
    route: 'birka', operator: 'Birka', port: 'STADSGARDEN', dir: 'dep', time: '17:30', other: 'Mariehamn',
    ship: 'Birka Gotland', ships: ['Birka Gotland'],
    times: { '2026-12-13': '15:30' }, others: { '2026-12-13': 'Riga' }, skip: ['2026-12-14'],
  },
  {
    route: 'birka', operator: 'Birka', port: 'STADSGARDEN', dir: 'arr', time: '14:30', other: 'Mariehamn',
    ship: 'Birka Gotland', ships: ['Birka Gotland'], rt: { locode: 'FIMHQ', fi: '07:30', dayOffset: 0 },
    skip: ['2026-12-14'],
  },

  // --- Tallink Silja Stockholm–Mariehamn–Helsingfors (tallink.com, tidtabell 1/4–31/12 2026) ---
  {
    route: 'ts-hel', operator: 'Tallink Silja', port: 'VARTAHAMNEN', dir: 'dep', time: '16:30', other: 'Helsingfors', via: ['Mariehamn'],
    ships: ['Silja Serenade', 'Silja Symphony'], times: { '2026-12-24': '15:30' },
  },
  {
    route: 'ts-hel', operator: 'Tallink Silja', port: 'VARTAHAMNEN', dir: 'arr', time: '10:00', other: 'Helsingfors', via: ['Mariehamn'],
    ships: ['Silja Serenade', 'Silja Symphony'], rt: { locode: 'FIMHQ', fi: '04:20', dayOffset: 0 }, times: { '2026-12-25': '11:00' },
  },
  // --- Tallink Stockholm–Mariehamn–Tallinn, Baltic Queen varannan dag (udda datum i december 2026) ---
  {
    route: 'ts-tll', operator: 'Tallink Silja', port: 'VARTAHAMNEN', dir: 'dep', time: '17:30', other: 'Tallinn', via: ['Mariehamn'],
    ship: 'Baltic Queen', ships: ['Baltic Queen'], every: { anchor: '2026-12-01', n: 2 },
  },
  {
    route: 'ts-tll', operator: 'Tallink Silja', port: 'VARTAHAMNEN', dir: 'arr', time: '10:30', other: 'Tallinn', via: ['Mariehamn'],
    ship: 'Baltic Queen', ships: ['Baltic Queen'], every: { anchor: '2026-12-01', n: 2 }, rt: { locode: 'FIMHQ', fi: '05:00', dayOffset: 0 },
  },
  // --- Tallink Silja Stockholm–Långnäs–Åbo, Baltic Princess (17/8–31/12 2026) ---
  {
    route: 'ts-abo', operator: 'Tallink Silja', port: 'VARTAHAMNEN', dir: 'dep', time: '07:00', other: 'Åbo', via: ['Långnäs'],
    ship: 'Baltic Princess', ships: ['Baltic Princess'], skip: ['2026-12-23..2026-12-26'],
  },
  {
    route: 'ts-abo', operator: 'Tallink Silja', port: 'VARTAHAMNEN', dir: 'arr', time: '06:10', other: 'Åbo', via: ['Långnäs'],
    ship: 'Baltic Princess', ships: ['Baltic Princess'], rt: { locode: 'FITKU', fi: '19:30', dayOffset: -1 }, skip: ['2026-12-23..2026-12-26'],
  },

  // --- Finnlines Kapellskär–Långnäs–Nådendal (finnlines.com, gäller till 23/12 2027) ---
  {
    route: 'fl-am', operator: 'Finnlines', port: 'KAPELLSKAR', dir: 'dep', time: '10:30', days: [1, 2], other: 'Nådendal', via: ['Långnäs'],
    ships: ['Finnsirius', 'Finncanopus'], skip: ['2026-12-14', '2026-12-25', '2026-12-26..2027-01-06'],
  },
  {
    route: 'fl-am', operator: 'Finnlines', port: 'KAPELLSKAR', dir: 'dep', time: '10:45', days: [3, 4, 5, 6, 7], other: 'Nådendal', via: ['Långnäs'],
    ships: ['Finnsirius', 'Finncanopus'], skip: ['2026-12-25', '2026-12-26..2027-01-06'],
  },
  {
    route: 'fl-pm', operator: 'Finnlines', port: 'KAPELLSKAR', dir: 'dep', time: '21:45', other: 'Nådendal', via: ['Långnäs'],
    ships: ['Finnsirius', 'Finncanopus'], skip: ['2026-12-25'],
  },
  {
    route: 'fl-pm', operator: 'Finnlines', port: 'KAPELLSKAR', dir: 'arr', time: '18:30', days: [1, 2], other: 'Nådendal', via: ['Långnäs'],
    ships: ['Finnsirius', 'Finncanopus'], rt: { locode: 'FINLI', fi: '10:45', dayOffset: 0 }, skip: ['2026-12-14', '2026-12-25'],
  },
  {
    route: 'fl-pm', operator: 'Finnlines', port: 'KAPELLSKAR', dir: 'arr', time: '17:45', days: [3, 4, 5, 6, 7], other: 'Nådendal', via: ['Långnäs'],
    ships: ['Finnsirius', 'Finncanopus'], rt: { locode: 'FINLI', fi: '10:00', dayOffset: 0 }, skip: ['2026-12-24', '2026-12-25', '2027-01-06'],
  },
  {
    route: 'fl-am', operator: 'Finnlines', port: 'KAPELLSKAR', dir: 'arr', time: '06:15', days: [1, 2, 3, 4, 5], other: 'Nådendal', via: ['Långnäs'],
    ships: ['Finnsirius', 'Finncanopus'], rt: { locode: 'FINLI', fi: '22:45', dayOffset: -1 }, skip: ['2026-12-25..2027-01-05'],
  },
  {
    route: 'fl-am', operator: 'Finnlines', port: 'KAPELLSKAR', dir: 'arr', time: '06:30', days: [6, 7], other: 'Nådendal', via: ['Långnäs'],
    ships: ['Finnsirius', 'Finncanopus'], rt: { locode: 'FINLI', fi: '22:45', dayOffset: -1 }, skip: ['2026-12-25..2027-01-05'],
  },

  // --- Eckerö Linjen Grisslehamn–Eckerö (eckerolinjen.se/turlista). Eckerö 08:00 lokal = 07:00 svensk. ---
  ...['10:00', '15:00', '20:00'].map((time) => ({
    route: 'eckero', operator: 'Eckerö Linjen', port: 'GRISSLEHAMN', dir: 'dep', time, other: 'Eckerö', ship: 'Eckerö', ships: ['Eckerö'],
    skip: ['2026-12-24..2026-12-25', '2027-01-07..2027-02-04', '2027-12-24..2027-12-25', ...(time === '10:00' ? ['2027-01-01', '2028-01-01'] : []), ...(time === '20:00' ? ['2027-06-25'] : [])],
  })),
  ...['09:00', '14:30', '19:30'].map((time) => ({
    route: 'eckero', operator: 'Eckerö Linjen', port: 'GRISSLEHAMN', dir: 'arr', time, other: 'Eckerö', ship: 'Eckerö', ships: ['Eckerö'],
    skip: ['2026-12-24..2026-12-25', '2027-01-07..2027-02-04', '2027-12-24..2027-12-25', ...(time === '09:00' ? ['2027-01-01', '2027-06-26', '2028-01-01'] : [])],
  })),
];

/** Helsingforsfartygen Gabriella och Viking Cinderella, med vinterns dockningar och julen. */
function helsinkiSailings() {
  const base = { route: 'vl-hel', operator: 'Viking Line', port: 'STADSGARDEN', other: 'Helsingfors', via: ['Mariehamn'], ships: ['Gabriella', 'Viking Cinderella'] };
  const dep = { ...base, dir: 'dep', time: '16:00' };
  const arr = { ...base, dir: 'arr', time: '10:10', rt: { locode: 'FIMHQ', fi: '04:30', dayOffset: 0 } };
  // Gabriella går från Stockholm 24/12 och 26/12, och sedan varannan dag.
  const rotation = { anchor: '2026-12-26', ships: ['Gabriella', 'Viking Cinderella'] };
  // 4–20/4 2027: Gabriella på dockning (sista tur Stockholm 3/4, första åter 21/4), bara Viking Cinderella varannan dag.
  const gabriellaApril = ['2027-04-05', '2027-04-07', '2027-04-09', '2027-04-11', '2027-04-13', '2027-04-15', '2027-04-17', '2027-04-19'];
  return [
    { ...dep, shipBy: rotation, from: '2026-10-01', until: '2027-01-06', times: { '2026-12-24': '14:00' } },
    { ...arr, shipBy: rotation, from: '2026-10-01', until: '2027-01-06', times: { '2026-12-24': '10:00', '2026-12-25': '12:00' } },
    // 7–26/1 2027: Viking Cinderella på dockning, bara Gabriella (varannan dag).
    { ...dep, ship: 'Gabriella', every: { anchor: '2027-01-07', n: 2 }, from: '2027-01-07', until: '2027-01-26' },
    { ...arr, ship: 'Gabriella', every: { anchor: '2027-01-07', n: 2 }, from: '2027-01-07', until: '2027-01-27' },
    // 27/1–17/2 2027: Gabriella går till Åbo, bara Viking Cinderella (ingen tur 30/1, charter).
    { ...dep, ship: 'Viking Cinderella', every: { anchor: '2027-01-28', n: 2 }, from: '2027-01-28', until: '2027-02-17', skip: ['2027-01-30'] },
    { ...arr, ship: 'Viking Cinderella', every: { anchor: '2027-01-28', n: 2 }, from: '2027-01-28', until: '2027-02-17', skip: ['2027-01-30'] },
    // Från 18/2 dagligen igen. 11–15/3: Whiskymässan, Gabriella ensam och senare avgång.
    { ...dep, shipBy: { anchor: '2027-02-18', ships: ['Gabriella', 'Viking Cinderella'] }, from: '2027-02-18', until: '2027-06-20', skip: ['2027-03-11', '2027-03-13', ...gabriellaApril], times: { '2027-03-12': '18:30', '2027-03-14': '18:30' } },
    { ...arr, shipBy: { anchor: '2027-02-20', ships: ['Gabriella', 'Viking Cinderella'] }, from: '2027-02-19', until: '2027-06-20', skip: ['2027-03-13', '2027-03-15', ...gabriellaApril] },
  ];
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-12-24" → dagnummer sedan 1970, så att datum kan räknas utan tidszoner. */
function dayNumber(date) {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

function addDays(date, n) {
  return new Date((dayNumber(date) + n) * DAY_MS).toISOString().slice(0, 10);
}

/** ISO-veckodag, 1 = måndag. */
function weekday(date) {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

function inList(list, date) {
  return (list || []).some((s) => {
    const [a, b] = String(s).split('..');
    return b ? date >= a && date <= b : date === a;
  });
}

/** Går turen det här datumet (svensk tid)? */
export function runsOn(s, date) {
  if (s.from && date < s.from) return false;
  if (s.until && date > s.until) return false;
  if (s.days && !s.days.includes(weekday(date))) return false;
  if (s.every && (((dayNumber(date) - dayNumber(s.every.anchor)) % s.every.n) + s.every.n) % s.every.n !== 0) return false;
  return !inList(s.skip, date);
}

/** Fartyget för turen ett visst datum, eller tomt om det inte går att säga. */
export function shipOn(s, date) {
  if (s.shipFrom) {
    let ship = s.ship || '';
    for (const [d, name] of Object.entries(s.shipFrom).sort()) if (date >= d) ship = name;
    return ship;
  }
  if (s.ship) return s.ship;
  if (s.shipBy) {
    const diff = dayNumber(date) - dayNumber(s.shipBy.anchor);
    const n = s.shipBy.ships.length;
    return s.shipBy.ships[((diff % n) + n) % n];
  }
  return '';
}

export function swedishPortByCode(code) {
  const c = String(code || '').toUpperCase();
  return SWEDISH_PORTS.find((p) => p.code === c) || null;
}

/** Finska hamnar som Digitraffic ska frågas om för en svensk hamns förseningar. */
export function realtimeLocodes(code) {
  const c = String(code || '').toUpperCase();
  return [...new Set(SAILINGS.filter((s) => s.port === c && s.rt).map((s) => s.rt.locode))];
}

function fold(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Hamnar som matchar sökningen: "Viking Line", "Värtahamnen", "Silja", "Grisslehamn". */
export function searchSwedishPorts(query, limit = 2) {
  const q = fold(query);
  if (q.length < 3) return [];
  const scored = [];
  for (const p of SWEDISH_PORTS) {
    const name = fold(p.name);
    const words = p.words.map(fold);
    const score = name.startsWith(q) ? 0 : words.some((w) => w.startsWith(q) || (q.length >= 5 && q.startsWith(w))) ? 1 : -1;
    if (score >= 0) scored.push({ score, p });
  }
  return scored
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(({ p }) => ({
      id: `${SWEDISH_PORT_PREFIX}${p.code}`,
      name: `${p.name} färjeterminal`,
      place: `${p.place} · ${p.operators}`,
      modes: ['Färja'],
    }));
}

/** 'YYYY-MM-DDTHH:MM' som minuter, utan tidszon (båda sidor är svensk tid). */
function localMinutes(s) {
  return Math.round(Date.parse(`${s}:00Z`) / 60000);
}

function fromMinutes(m) {
  return new Date(m * 60000).toISOString().slice(0, 16);
}

/**
 * Tidtabellens förseningar för ankomster: fartyget som lämnade sista finska/åländska hamnen.
 * calls: normaliserade anlöp (normalizeCalls i lib/seaFerries.mjs). Returnerar minuter sent
 * (0 eller mer), 'cancelled' eller null om inget anlöp hittades.
 */
function realtimeFor(s, date, calls, toLocal) {
  if (!s.rt || !calls.length) return null;
  const depDate = addDays(date, s.rt.dayOffset || 0);
  const planned = localMinutes(`${depDate}T${s.rt.fi}`) - 60;
  const ships = s.ships.map((n) => n.toUpperCase());
  let best = null;
  for (const c of calls) {
    if (c.port && c.port.toUpperCase() !== s.rt.locode) continue;
    if (!ships.includes(String(c.vesselName || '').toUpperCase())) continue;
    const iso = c.atd || c.etd;
    if (!iso) continue;
    const local = toLocal(iso);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) continue;
    const diff = localMinutes(local) - planned;
    if (Math.abs(diff) > 180) continue;
    if (!best || Math.abs(diff) < Math.abs(best.diff)) best = { diff, done: Boolean(c.atd), cancelled: c.cancelled, ship: c.vesselName, port: portName(s.rt.locode) };
  }
  return best;
}

function titleCase(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/(^|[\s-])(\p{L})/gu, (m, sep, ch) => sep + ch.toUpperCase());
}

/**
 * Tavlan för en svensk färjehamn de närmaste 24 timmarna.
 * @param {string} code Hamnen, t.ex. "STADSGARDEN".
 * @param {'departures'|'arrivals'} direction
 * @param {number} nowMs
 * @param {(iso: string) => string} toLocal ISO-tid till 'YYYY-MM-DDTHH:MM' svensk tid.
 * @param {object[]} calls Normaliserade anlöp från Digitraffic (får vara tom).
 */
export function swedishFerryBoard(code, direction, nowMs, toLocal, calls = []) {
  const port = String(code || '').toUpperCase();
  const arrivals = direction === 'arrivals';
  const nowLocal = toLocal(new Date(nowMs).toISOString());
  const now = localMinutes(nowLocal);
  const today = nowLocal.slice(0, 10);
  const days = [addDays(today, -1), today, addDays(today, 1)];
  const sailings = SAILINGS.filter((s) => s.port === port);

  // Ankomsterna med försening, även när tavlan visar avgångar (för varningen på avgången).
  const arrivalInfo = [];
  for (const date of days) {
    for (const s of sailings) {
      if (s.dir !== 'arr' || !runsOn(s, date)) continue;
      const time = (s.times && s.times[date]) || s.time;
      const at = localMinutes(`${date}T${time}`);
      const rt = realtimeFor(s, date, calls, toLocal);
      arrivalInfo.push({ s, date, time, at, rt });
    }
  }

  const rows = [];
  if (arrivals) {
    for (const a of arrivalInfo) {
      const delay = a.rt && !a.rt.cancelled && a.rt.diff >= 5 ? a.rt.diff : 0;
      const expected = a.at + delay;
      if (expected < now - 2 || a.at > now + 24 * 60) continue;
      rows.push(row(a.s, a.date, a.time, expected, delay, a.rt, true));
    }
  } else {
    for (const date of days) {
      for (const s of sailings) {
        if (s.dir !== 'dep' || !runsOn(s, date)) continue;
        const time = (s.times && s.times[date]) || s.time;
        const at = localMinutes(`${date}T${time}`);
        if (at < now - 2 || at > now + 24 * 60) continue;
        // Samma rutts fartyg in hit tidigare samma dag: kommer det sent kan avgången bli sen.
        const inbound = arrivalInfo
          .filter((a) => a.s.route === s.route && a.date === date && a.at <= at)
          .sort((x, y) => y.at - x.at)[0];
        const late = inbound && inbound.rt && !inbound.rt.cancelled && inbound.rt.diff >= 10 && inbound.at + inbound.rt.diff > at - 30 ? inbound.rt.diff : 0;
        rows.push(row(s, date, time, at, 0, null, false, late));
      }
    }
  }
  return rows.sort((x, y) => x.expectedAt.localeCompare(y.expectedAt)).slice(0, 30);
}

function row(s, date, time, expected, delay, rt, arrivals, inboundLate = 0) {
  const ship = shipOn(s, date) || (rt && rt.ship ? titleCase(rt.ship) : '');
  const other = (s.others && s.others[date]) || s.other;
  // Fartyget står vid rederiet (grå text); deviation är bara för avvikelser (signalfärg).
  const info = [];
  if (s.times && s.times[date]) info.push('Ändrad tid i dag');
  if (rt && rt.done && delay >= 5) info.push(`Lämnade ${rt.port} ${delay} min sent`);
  if (inboundLate) info.push(`Fartyget väntas in ${inboundLate} min sent, avgången kan bli sen`);
  const expectedAt = fromMinutes(expected);
  return {
    id: `sf-${s.route}-${s.dir}-${date}-${time}`,
    line: ship ? `${s.operator} · M/S ${ship} BÅT` : `${s.operator} BÅT`,
    operator: s.operator,
    destination: other,
    scheduledTime: time,
    newTime: delay >= 5 ? expectedAt.slice(11) : '',
    estimatedTime: expectedAt.slice(11),
    expectedAt,
    delayMinutes: delay,
    status: rt && rt.cancelled ? 'cancelled' : delay >= 5 ? 'delayed' : 'on-time',
    hasRealtime: Boolean(rt),
    track: '',
    deviation: info.join(' • '),
    viaStops: s.via || [],
    directionType: arrivals ? 'arrivals' : 'departures',
    transportMode: 'ferry',
  };
}
