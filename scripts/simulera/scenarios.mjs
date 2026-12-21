// Störningsfall för tåg på biljett (Min resa) och Mitt tåg. Varje fall är vad Trafikverket
// skulle skicka vid en viss tid, i rå TrainAnnouncement-form, så att serverns trainJourney
// används precis som i drift. `good` säger vad en resenär behöver höra just då.
//
// Tåget: Stockholm C 13:25 – Lund C 17:40 – Malmö C 17:53 (som SJ 535, 8 dec 2026).

export const DATE = '2026-12-08';
export const ROUTE = [
  ['Stockholm C', null, '13:25'],
  ['Norrköping C', '14:40', '14:41'],
  ['Linköping C', '15:06', '15:08'],
  ['Nässjö C', '15:56', '15:57'],
  ['Alvesta', '16:30', '16:31'],
  ['Hässleholm C', '17:11', '17:12'],
  ['Lund C', '17:40', '17:41'],
  ['Malmö C', '17:53', null],
];

const add = (hhmm, min) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + min;
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** Tåget har gått i tid (eller `late` min sent) till och med `name`. */
export function ranUntil(name, late = 0, { left = true } = {}) {
  const out = {};
  for (const [n, arr, dep] of ROUTE) {
    out[n] = { ...(arr ? { arrAct: add(arr, late) } : {}), ...(dep && (n !== name || left) ? { depAct: add(dep, late) } : {}) };
    if (n === name) break;
  }
  return out;
}

const merge = (...xs) => {
  const out = {};
  for (const x of xs) for (const [k, v] of Object.entries(x || {})) out[k] = { ...(out[k] || {}), ...v };
  return out;
};
/** Samma ändring på flera stationer. */
const each = (names, v) => Object.fromEntries(names.map((n) => [n, v]));
const SOUTH = ['Hässleholm C', 'Lund C', 'Malmö C'];

export const SCENARIOS = [
  {
    id: 'stopp-invanta-tid',
    title: 'Totalstopp: Invänta tid + Olycka efter Alvesta (Nils fall)',
    to: 'Lund C',
    at: [
      ['17:12', merge(ranUntil('Alvesta', 1), each(SOUTH, { dev: ['Invänta tid', 'Olycka'] })), { plan: { must: ['Ny tid saknas', 'Olycka'], not: ['Kliv av om', 'Framme 17:40'] }, mine: { must: ['ny tid saknas'] } }],
      ['18:08', merge(ranUntil('Alvesta', 1), each(SOUTH, { dev: ['Invänta tid', 'Olycka'] })), { plan: { must: ['Ny tid saknas'], not: ['\nFramme'] }, mine: { not: ['Framme i Lund C 17:40'] } }],
      ['20:10', merge(ranUntil('Lund C', 145)), { plan: { must: ['\nFramme', '20:05'] } }],
      ['21:20', merge(ranUntil('Lund C', 145)), { plan: { must: ['(kortet visas inte)'] } }],
    ],
    good: 'Ingen nedräkning och aldrig Framme förrän tåget har kommit. Orsak och var tåget är.',
  },
  {
    id: 'sen-med-prognos',
    title: 'Försenat 25 min med ny tid',
    to: 'Lund C',
    at: [
      ['17:20', merge(ranUntil('Hässleholm C', 25), { 'Lund C': { arrEst: '18:05', dev: ['Signalfel'] } })],
      ['17:50', merge(ranUntil('Hässleholm C', 25), { 'Lund C': { arrEst: '18:05', dev: ['Signalfel'] } }), { plan: { must: ['Kliv av om 15 min', '25 min sent', 'Signalfel'] } }],
    ],
    good: 'Kliv av om N min räknat på 18:05, "25 min sent" och orsaken.',
  },
  {
    id: 'installt-fore',
    title: 'Hela tåget inställt, före avgång',
    to: 'Lund C',
    at: [['11:00', each(ROUTE.map((r) => r[0]), { canceled: true, dev: ['Inställt', 'Fordonsfel'] }), { plan: { must: ['Inställt'] }, mine: { must: ['Inställt'] } }]],
    good: 'Inställt, och vad man gör nu.',
  },
  {
    id: 'kortad-resa',
    title: 'Tåget vänder i Hässleholm: Lund och Malmö inställda medan man sitter på tåget',
    to: 'Lund C',
    at: [['17:00', merge(ranUntil('Alvesta'), each(['Lund C', 'Malmö C'], { canceled: true, dev: ['Inställt', 'Olycka'] })), { plan: { must: ['Kliv av i Hässleholm C'], not: ['vilken avgång'] }, mine: { must: ['slutar i Hässleholm C'] } }]],
    good: 'Tåget slutar i Hässleholm: kliv av där, resan till Lund får du ordna (ersättning). Inte "kolla vilken avgång du får ta i stället" som om man stod på perrongen.',
  },
  {
    id: 'ersatts-av-buss',
    title: 'Ersätts av buss från Hässleholm',
    to: 'Lund C',
    at: [['17:00', merge(ranUntil('Alvesta'), each(['Lund C', 'Malmö C'], { dev: ['Ersätts av buss', 'Banarbete'] })), { plan: { must: ['Byt till buss i Hässleholm C'], not: ['Kliv av om'] }, mine: { must: ['Buss ersätter'] } }]],
    good: 'Byt till buss i Hässleholm, inte "Kliv av Lund C om 40 min".',
  },
  {
    id: 'invanta-tid-pa-perrongen',
    title: 'Invänta tid redan vid påstigningen, före avgång',
    to: 'Lund C',
    at: [
      ['13:10', each(ROUTE.map((r) => r[0]), { dev: ['Invänta tid', 'Fordonsfel'] }), { plan: { must: ['ny tid saknas'] } }],
      ['13:40', each(ROUTE.map((r) => r[0]), { dev: ['Invänta tid', 'Fordonsfel'] }), { plan: { must: ['Har inte gått än'], not: ['Kliv av om'] } }],
    ],
    good: 'Försenat, ny tid saknas, var på stationen ändå. Efter 13:25 inte "Kliv av om …" när tåget inte har gått.',
  },
  {
    id: 'sparandring',
    title: 'Spårändring vid påstigningen',
    to: 'Lund C',
    at: [['13:05', { 'Stockholm C': { track: '15', dev: ['Spårändrat'] } }, { plan: { must: ['Spår 15'] } }]],
    good: 'Nytt spår syns.',
  },
  {
    id: 'tidig-ankomst',
    title: 'Kommer fram 5 min tidigt',
    to: 'Lund C',
    at: [['17:36', merge(ranUntil('Hässleholm C'), { 'Lund C': { arrAct: '17:35' } }), { plan: { must: ['\nFramme'] } }]],
    good: 'Framme.',
  },
  {
    id: 'byte-missas',
    title: 'Försening gör att bytet till bussen i Lund missas',
    to: 'Lund C',
    onward: { line: 'Buss 171', direction: 'Dalby', from: 'Lund C', dep: '17:52', to: 'Dalby', arr: '18:10' },
    at: [['17:30', merge(ranUntil('Hässleholm C', 25), { 'Lund C': { arrEst: '18:05' } }), { plan: { must: ['Du hinner inte Buss 171 17:52'] } }]],
    good: 'Du missar bussen 17:52: ta nästa. Inte "Byt till buss 17:52" som om den hinns.',
  },
  {
    id: 'flodet-nere',
    title: 'Trafikverket svarar inte (502) under resan',
    to: 'Lund C',
    fail: true,
    at: [['17:12', {}, { plan: { must: ['Vi når inte Trafikverket'] } }], ['18:08', {}, { plan: { must: ['Bör vara framme'], not: ['\nFramme\n'] }, mine: { must: ['Vi når inte Trafikverket'] } }]],
    good: 'Säg att tåget inte kan följas just nu, inte Framme på tidtabellen.',
  },
];

// ── Omgång 2 (Nils 8 dec 2026: "Vill du testa fler saker?") ──────────────────────────────────

const P = (name, time, track = '') => ({ name, time, rtTime: '', track, date: DATE });
/** Pendeltåg till Stockholm C och sedan tåg 535: resan börjar före tåget. */
function withFeeder({ ticketTrip }) {
  const anchor = { kind: 'train', number: '535', label: 'Tåg 535', date: DATE, dep: '13:25', from: 'Stockholm C', track: '12a', to: 'Lund C', arr: '17:40', arrDate: DATE, margin: 20 };
  const feeder = {
    dep: '12:30', arr: '12:55', depDate: DATE, arrDate: DATE, minutes: 25, changes: 0,
    legs: [
      { kind: 'walk', from: P('Hemma', '12:30'), to: P('Solna station', '12:36'), minutes: 6, meters: 400 },
      { kind: 'ride', mode: 'commuter', line: 'Pendeltåg 41', direction: 'Södertälje centrum', from: P('Solna station', '12:40', '2'), to: P('Stockholm City', '12:55'), minutes: 15, cancelled: false },
    ],
  };
  return { to: 'Lund C', from: 'Hemma', trip: ticketTrip(feeder, anchor), savedAt: 0, anchor };
}

const FLIGHT = { id: 'f1', flightId: 'SK1415', airline: 'SAS', airlineIata: 'SK', place: 'Luleå', scheduledAt: `${DATE}T08:40`, scheduledTime: '08:40', expectedAt: `${DATE}T08:40`, status: 'on-time', terminal: '4', gate: '' };
function flightTrip({ ticketTrip }) {
  const anchor = { kind: 'flight', number: 'SK1415', label: 'Flyg SK1415', operator: 'SAS', date: DATE, dep: '08:40', from: 'Arlanda flygplats', track: 'terminal 4', to: 'Luleå', margin: 75, airport: 'ARN', scheduledAt: `${DATE}T08:40` };
  const feeder = {
    dep: '06:40', arr: '07:05', depDate: DATE, arrDate: DATE, minutes: 25, changes: 0,
    legs: [{ kind: 'ride', mode: 'train', line: 'Arlanda Express', direction: 'Arlanda', from: P('Stockholm C', '06:40', '1'), to: P('Arlanda flygplats', '07:05'), minutes: 25, cancelled: false }],
  };
  return { to: 'Luleå', from: 'Stockholm C', trip: ticketTrip(feeder, anchor), savedAt: 0, anchor };
}
/** Flygtavlan med flyget i läget `f` (null: tavlan svarar inte, 'gone': flyget borta från tavlan). */
const board = (f) => (url) => (url.includes('action=flights') ? (f === null ? null : { flights: f === 'gone' ? [] : [{ ...FLIGHT, ...f }] }) : undefined);

SCENARIOS.push(
  {
    id: 'installt-mitt-i',
    title: 'Allt efter Alvesta inställt medan tåget står där',
    to: 'Lund C',
    at: [['16:50', merge(ranUntil('Alvesta', 0, { left: false }), each(SOUTH, { canceled: true, dev: ['Inställt', 'Olycka'] })), { plan: { must: ['Kliv av i Alvesta'], not: ['vilken avgång'] }, mine: { must: ['slutar i Alvesta'] } }]],
    good: 'Tåget slutar i Alvesta: kliv av där. Inte "kolla vilken avgång du får ta".',
  },
  {
    id: 'ankomst-saknas',
    title: 'Trafikverket missar ankomsten i Lund men tåget har gått vidare till Malmö',
    to: 'Lund C',
    at: [['18:00', merge(ranUntil('Hässleholm C'), { 'Malmö C': { arrAct: '17:54' } }), { plan: { must: ['\nFramme'], not: ['Inte framme än'] } }]],
    good: 'Framme: tåget är redan i Malmö, då har det passerat Lund.',
  },
  {
    id: 'prel-tid',
    title: 'Preliminär ny tid (Prel. tid)',
    to: 'Lund C',
    at: [['17:20', merge(ranUntil('Hässleholm C', 15), { 'Lund C': { arrEst: '17:55', dev: ['Prel. tid', 'Växelfel'] } }), { plan: { must: ['Kliv av om 35 min', 'preliminär'] } }]],
    good: 'Räkna på 17:55 men säg att tiden är preliminär.',
  },
  {
    id: 'sen-fore-pendeln',
    title: 'Tåg 535 är 20 min sent, och du har inte gått hemifrån än',
    to: 'Lund C',
    planned: withFeeder,
    at: [['12:10', { 'Stockholm C': { depEst: '13:45' } }, { plan: { must: ['20 min sent', 'Håll tiden ändå'] } }]],
    good: 'Gå som planerat, och säg att tåget är 20 min sent men att förseningar kan krympa.',
  },
  {
    id: 'flyg-sent',
    title: 'Flyget är 45 min sent',
    noMyTrain: true,
    planned: flightTrip,
    respond: board({ status: 'delayed', delayMinutes: 45, newTime: '09:25', expectedAt: `${DATE}T09:25` }),
    at: [['06:00', {}, { plan: { must: ['45 min sent'] } }]],
    good: 'Flyget är 45 min sent. Håll tiden ändå.',
  },
  {
    id: 'flyg-installt',
    title: 'Flyget är inställt',
    noMyTrain: true,
    planned: flightTrip,
    respond: board({ status: 'cancelled' }),
    at: [['06:00', {}, { plan: { must: ['Inställt', 'flygbolaget'] } }]],
    good: 'Inställt, kolla med flygbolaget.',
  },
  {
    id: 'flyg-gate',
    title: 'Gate meddelad när du är på flygplatsen',
    noMyTrain: true,
    planned: flightTrip,
    respond: board({ gate: 'F35' }),
    at: [['07:40', {}, { plan: { must: ['F35'] } }]],
    good: 'Gate F35 syns.',
  },
  {
    id: 'flyg-tavla-nere',
    title: 'Flygtavlan svarar inte',
    noMyTrain: true,
    planned: flightTrip,
    respond: board(null),
    at: [['06:00', {}, { plan: { must: ['Vi når inte flygplatsen'] } }]],
    good: 'Säg att flyget inte kan följas just nu.',
  },
  {
    id: 'flyg-har-gatt',
    title: 'Flyget har lyft och är borta från tavlan',
    noMyTrain: true,
    planned: flightTrip,
    respond: board('gone'),
    at: [['08:55', {}, { plan: { must: ['Trevlig resa'], not: ['Vi når inte'] } }]],
    good: 'Trevlig resa.',
  }
);

// ── Omgång 3: buss och T-bana live, flyg till landning (Nils 8 dec 2026: "Bygg båda") ─────────

const B = (name, id, time) => ({ name, time, rtTime: '', track: '', date: DATE, id });
function busTrip() {
  return {
    to: 'T-Centralen',
    from: 'Hemma',
    savedAt: 0,
    trip: {
      dep: '08:05', arr: '08:46', depDate: DATE, arrDate: DATE, minutes: 41, changes: 1,
      legs: [
        { kind: 'walk', from: B('Hemma', '', '08:05'), to: B('Herrängens gård', '740001', '08:10'), minutes: 5, meters: 300 },
        { kind: 'ride', mode: 'bus', line: 'Buss 144', direction: 'Fruängen', from: B('Herrängens gård', '740001', '08:12'), to: B('Fruängen', '740002', '08:22'), minutes: 10, cancelled: false },
        { kind: 'walk', transfer: true, from: B('Fruängen', '740002', '08:22'), to: B('Fruängen', '740002', '08:26'), minutes: 4, meters: 100 },
        { kind: 'ride', mode: 'subway', line: 'Tunnelbana 14', direction: 'Mörby centrum', from: B('Fruängen', '740002', '08:28'), to: B('T-Centralen', '740003', '08:46'), minutes: 18, cancelled: false },
      ],
    },
  };
}
/** Trafiklabs tur som tripJourney skriver den. `bus` och `metro` är hållplatserna i turen. */
const stop = (name, areaId, part, extra = {}) => ({ name, areaId, signature: areaId, passed: false, ...part, ...extra });
function trips({ bus, metro }) {
  return (url) => {
    if (url.includes('action=findtrip')) return url.includes('line=Buss') ? { id: 'buss144', date: DATE } : { id: 'tbana14', date: DATE };
    if (url.includes('action=trip')) return { stops: url.includes('buss144') ? bus : metro };
    return undefined;
  };
}
const busOnTime = (passedFrom = false, extra = {}) => [
  stop('Herrängens gård', '740001', { departure: { scheduled: '08:12', delay: 0 } }, { passed: passedFrom, ...extra }),
  stop('Fruängen', '740002', { arrival: { scheduled: '08:22', delay: 0 } }),
];
const metroOnTime = [
  stop('Fruängen', '740002', { departure: { scheduled: '08:28', delay: 0 } }),
  stop('T-Centralen', '740003', { arrival: { scheduled: '08:46', delay: 0 } }),
];

const LLA = { ...FLIGHT, id: 'a1', place: 'Stockholm', scheduledAt: `${DATE}T10:05`, scheduledTime: '10:05', expectedAt: `${DATE}T10:05` };
function flightToLulea(args) {
  const p = flightTrip(args);
  return { ...p, anchor: { ...p.anchor, toAirport: 'LLA' } };
}
/** Avgångstavlan på Arlanda och ankomsttavlan i Luleå. `arr` null: Luleå svarar inte. */
const boards = (dep, arr) => (url) => {
  if (!url.includes('action=flights')) return undefined;
  if (url.includes('direction=arrivals')) return arr === null ? null : { flights: [{ ...LLA, ...arr }] };
  return { flights: [{ ...FLIGHT, ...dep }] };
};

SCENARIOS.push(
  {
    id: 'buss-installd',
    title: 'Bussen till T-banan är inställd',
    noMyTrain: true,
    planned: busTrip,
    respond: trips({ bus: busOnTime(false, { cancelled: true }), metro: metroOnTime }),
    at: [['07:58', {}, { plan: { must: ['Inställd', 'Sök en ny resa'], not: ['Gå om'] } }]],
    good: 'Buss 144 är inställd: sök en ny resa. Inte "Gå om 7 min".',
  },
  {
    id: 'buss-sen-missar-tbanan',
    title: 'Bussen är 8 min sen och bytet till T-banan hinns inte',
    noMyTrain: true,
    planned: busTrip,
    respond: trips({
      bus: [
        stop('Herrängens gård', '740001', { departure: { scheduled: '08:12', estimated: '08:20', delay: 8 } }),
        stop('Fruängen', '740002', { arrival: { scheduled: '08:22', estimated: '08:30', delay: 8 } }),
      ],
      metro: metroOnTime,
    }),
    at: [['08:05', {}, { plan: { must: ['går 8 min sent', 'Du hinner inte T‑bana 14 08:28'] } }]],
    good: 'Bussen går 8 min sent och du hinner inte T-banan 08:28.',
  },
  {
    id: 'buss-i-tid',
    title: 'I bussen, i tid',
    noMyTrain: true,
    planned: busTrip,
    respond: trips({ bus: busOnTime(true), metro: metroOnTime }),
    at: [['08:15', {}, { plan: { must: ['Kliv av om 7 min'], not: ['Inte framme'] } }]],
    good: 'Kliv av om 7 min.',
  },
  {
    id: 'tbana-sen',
    title: 'T-banan är 12 min sen',
    noMyTrain: true,
    planned: busTrip,
    respond: trips({
      bus: busOnTime(true).map((s) => ({ ...s, passed: true })),
      metro: [
        stop('Fruängen', '740002', { departure: { scheduled: '08:28', actual: '08:40', delay: 12 } }, { passed: true }),
        stop('T-Centralen', '740003', { arrival: { scheduled: '08:46', estimated: '08:58', delay: 12 } }),
      ],
    }),
    at: [['08:50', {}, { plan: { must: ['Kliv av om 8 min', '12 min sent', 'Framme 08:58'], not: ['\nFramme\n'] } }]],
    good: 'Kliv av om 8 min, 12 min sent. Inte Framme 08:46.',
  },
  {
    id: 'flyg-i-luften',
    title: 'Flyget är i luften och landar 15 min sent',
    noMyTrain: true,
    planned: flightToLulea,
    respond: boards({ done: true }, { expectedAt: `${DATE}T10:20`, newTime: '10:20', status: 'delayed' }),
    at: [['09:30', {}, { plan: { must: ['Landar 10:20', '15 min sent'] } }]],
    good: 'Landar 10:20, 15 min sent.',
  },
  {
    id: 'flyg-landat',
    title: 'Flyget har landat',
    noMyTrain: true,
    planned: flightToLulea,
    respond: boards({ done: true }, { expectedAt: `${DATE}T10:22`, newTime: '10:22', done: true }),
    at: [['10:25', {}, { plan: { must: ['Landat', 'Landade 10:22'] } }]],
    good: 'Landat 10:22.',
  },
  {
    id: 'flyg-inte-landat',
    title: 'Klockan har passerat väntad landning men flyget har inte landat',
    noMyTrain: true,
    planned: flightToLulea,
    respond: boards({ done: true }, { expectedAt: `${DATE}T10:20`, newTime: '10:20' }),
    at: [['10:40', {}, { plan: { must: ['Inte landat än', 'Väntad landning 10:20'], not: ['\nLandat'] } }]],
    good: 'Inte landat än. Aldrig "Landat" på tidtabellen.',
  },
  {
    id: 'flyg-ankomsttavla-nere',
    title: 'Ankomsttavlan i Luleå svarar inte',
    noMyTrain: true,
    planned: flightToLulea,
    respond: boards({ done: true }, null),
    at: [['09:30', {}, { plan: { must: ['Trevlig resa'] } }]],
    good: 'Trevlig resa, som förut.',
  }
,
  // Tre fält i TrainAnnouncement som inte lästes förut (Nils 9 dec 2026, lib/trainNotes.mjs).
  {
    id: 'ersattningsbuss-fran-start',
    title: 'Sträckan körs med buss redan från Stockholm C (TypeOfTraffic Buss)',
    to: 'Lund C',
    before: true,
    at: [['12:50', each(ROUTE.map((r) => r[0]), { traffic: 'Buss' }), { plan: { must: ['Buss går i stället för tåget', 'inte till spåret'] } }]],
    good: 'Det är en buss, inte ett tåg: gå till ersättningstrafikens hållplats, inte till spåret.',
  },
  {
    id: 'pastigning-ej-tillaten',
    title: 'Tåget stannar i Stockholm C men påstigning är inte tillåten',
    to: 'Lund C',
    before: true,
    at: [['12:50', { 'Stockholm C': { other: ['Påstigning ej tillåten'] } }, { plan: { must: ['Du får inte kliva på här'] } }]],
    good: 'Du får inte kliva på här. Fråga trafikbolaget eller sök en annan resa.',
  },
  {
    id: 'avstigning-ej-tillaten',
    title: 'Tåget stannar i Lund C men avstigning är inte tillåten',
    to: 'Lund C',
    at: [['17:00', merge(ranUntil('Alvesta'), { 'Lund C': { other: ['Avstigning ej tillåten'] } }), { plan: { must: ['avstigning är inte tillåten'] }, mine: { must: ['avstigning är inte tillåten'] } }]],
    good: 'Avstigning är inte tillåten i Lund C: fråga personalen var du ska kliva av.',
  },
  {
    id: 'planerad-ny-tid',
    title: 'Banarbete: planerad ny ankomst 17:55 men ingen prognos (PlannedEstimatedTimeAtLocation)',
    to: 'Lund C',
    at: [['17:20', merge(ranUntil('Hässleholm C'), { 'Lund C': { arrPlan: '17:55' } }), { plan: { must: ['Kliv av om 35 min'], not: ['Kliv av om 20 min'] }, mine: { must: ['17:55'] } }]],
    good: 'Räkna på den planerade tiden 17:55, inte tidtabellens 17:40.',
  }
);

// ── Omgång 4 (Nils 9 dec 2026: "gör fler testskott på blindspots") ──────────────────────────

SCENARIOS.push(
  {
    id: 'sparandring-pastigning',
    title: 'Spårändring på Stockholm C: 12a blir 14 före avgång',
    to: 'Lund C',
    before: true,
    at: [['13:05', { 'Stockholm C': { track: '14', dev: ['Spårändrat'] } }, { plan: { must: ['Spår 14'], not: ['Spår 12a'] } }]],
    good: 'Nya spåret, 14. Aldrig det gamla 12a.',
  },
  {
    id: 'gatt-utan-dig',
    title: 'Tåget har gått från Stockholm C och du var inte ombord',
    to: 'Lund C',
    before: true,
    at: [['13:31', ranUntil('Stockholm C'), { plan: { not: ['Går om', 'Spring'] } }]],
    good: 'Ingen nedräkning till ett tåg som redan gått.',
  },
  {
    id: 'flodet-nere-fore',
    title: 'Trafikverket svarar inte, före avgång',
    to: 'Lund C',
    before: true,
    fail: true,
    at: [['12:50', {}, { plan: { must: ['Vi når inte Trafikverket'] } }]],
    good: 'Säg att tåget inte kan följas just nu, men visa tidtabellen.',
  },
  {
    id: 'buss-omledd',
    title: 'Bussen är omledd och 6 min sen, med störningstext från Trafiklab',
    noMyTrain: true,
    planned: busTrip,
    respond: trips({
      bus: [
        stop('Herrängens gård', '740001', { departure: { scheduled: '08:12', estimated: '08:18', delay: 6 } }, { deviation: ['Omledning via Fruängsgården'] }),
        stop('Fruängen', '740002', { arrival: { scheduled: '08:22', estimated: '08:28', delay: 6 } }, { deviation: ['Omledning via Fruängsgården'] }),
      ],
      metro: metroOnTime,
    }),
    at: [['08:05', {}, { plan: { must: ['6 min sent', 'Omledning'] } }]],
    good: 'Bussen går 6 min sent och varför: omledning.',
  },
  {
    id: 'buss-trip-nere',
    title: 'Trafiklab svarar inte på bussens tur',
    noMyTrain: true,
    planned: busTrip,
    respond: (url) => (url.includes('action=findtrip') || url.includes('action=trip') ? null : undefined),
    at: [['08:05', {}, { plan: { must: ['Herrängens gård 08:12'], not: ['Inställd', 'sent'] } }]],
    good: 'Resan som planerat, inget påhittat inställt eller försenat.',
  },
  {
    id: 'flyg-omdirigerat',
    title: 'Flyget till Luleå leds om (Omdirigerad) och landar inte i Luleå',
    noMyTrain: true,
    planned: flightToLulea,
    respond: boards({ done: true }, { statusText: 'Omdirigerad', status: 'on-time', expectedAt: `${DATE}T10:05` }),
    at: [['10:30', {}, { plan: { must: ['Omdirigerat'], not: ['\nLandat', 'Landar 10:05'] } }]],
    good: 'Flyget leds om till en annan flygplats: kolla med flygbolaget. Inte "Landar 10:05".',
  },
  {
    id: 'flyg-landar-tidigt',
    title: 'Flyget landar 12 min tidigt',
    noMyTrain: true,
    planned: flightToLulea,
    respond: boards({ done: true }, { expectedAt: `${DATE}T09:53`, newTime: '' }),
    at: [['09:30', {}, { plan: { must: ['Landar 09:53'] } }]],
    good: 'Landar 09:53, tidigare än tidtabellen.',
  },
  {
    id: 'flyg-gate-stangd',
    title: 'Gate stängd medan du fortfarande är på väg',
    noMyTrain: true,
    planned: flightTrip,
    respond: board({ gate: 'F35', gateText: 'Gate stängd' }),
    at: [['08:30', {}, { plan: { must: ['Gate F35 är stängd', 'Kontakta SAS'] } }]],
    good: 'Gate stängd. Kontakta flygbolaget.',
  }
);

// Buggpanelen 9 dec 2026: en nattbuss som blir sen förbi midnatt. Realtiden 00:20 får planerat
// datum, så kortet trodde att bussen gått för 23,5 timme sedan och sade Framme.
const NEXT_DAY = '2026-12-09';
function nightBus() {
  return {
    to: 'Fruängen',
    from: 'Hemma',
    savedAt: 0,
    trip: {
      dep: '23:45', arr: '00:00', depDate: DATE, arrDate: NEXT_DAY, minutes: 15, changes: 0,
      legs: [
        { kind: 'walk', from: B('Hemma', '', '23:45'), to: B('Herrängens gård', '740001', '23:48'), minutes: 3, meters: 200 },
        { kind: 'ride', mode: 'bus', line: 'Buss 144', direction: 'Fruängen', from: B('Herrängens gård', '740001', '23:50'), to: { ...B('Fruängen', '740002', '00:00'), date: NEXT_DAY }, minutes: 10, cancelled: false },
      ],
    },
  };
}
SCENARIOS.push({
  id: 'nattbuss-over-midnatt',
  title: 'Nattbussen 23:50 är 30 min sen och går 00:20',
  noMyTrain: true,
  planned: nightBus,
  respond: trips({
    bus: [
      stop('Herrängens gård', '740001', { departure: { scheduled: '23:50', estimated: '00:20', delay: 30 } }),
      stop('Fruängen', '740002', { arrival: { scheduled: '00:00', estimated: '00:30', delay: 30 } }),
    ],
    metro: metroOnTime,
  }),
  at: [['23:55', {}, { plan: { must: ['00:20'], not: ['\nFramme', '(kortet visas inte)'] } }]],
  good: 'Bussen går 00:20, 30 min sent. Inte Framme och inte borta.',
});

// Veckosvepet 21 dec 2026 (Min resa): promenaden hem räknades in i bytet, en inställd del
// längre fram syntes inte, och kortet sade Framme med promenaden kvar.
function busThenWalk({ metroCancelled = false } = {}) {
  const p = busTrip();
  const legs = p.trip.legs.filter((l) => !l.transfer).map((l) => (l.mode === 'subway' ? { ...l, from: { ...l.from, time: '08:24' }, cancelled: metroCancelled } : l));
  legs.push({ kind: 'walk', from: B('T-Centralen', '740003', '08:46'), to: B('Jobbet', '', '08:55'), minutes: 9, meters: 700 });
  return { ...p, to: 'Jobbet', trip: { ...p.trip, arr: '08:55', legs } };
}
SCENARIOS.push(
  {
    id: 'byte-samma-hallplats-promenad-sist',
    title: 'Bussen 2 min sen, byte på samma hållplats, sedan 9 min promenad hem',
    noMyTrain: true,
    planned: () => busThenWalk(),
    respond: trips({
      bus: [
        stop('Herrängens gård', '740001', { departure: { scheduled: '08:12', estimated: '08:14', delay: 2 } }, { passed: true }),
        stop('Fruängen', '740002', { arrival: { scheduled: '08:22', estimated: '08:23', delay: 1 } }),
      ],
      metro: [stop('Fruängen', '740002', { departure: { scheduled: '08:24', delay: 0 } }), stop('T-Centralen', '740003', { arrival: { scheduled: '08:46', delay: 0 } })],
    }),
    at: [['08:18', {}, { plan: { not: ['Du hinner inte'] } }]],
    good: 'Bussen hinner till T-banan: ingen varning om bytet.',
  },
  {
    id: 'installd-del-langre-fram',
    title: 'T-banan längre fram i resan är inställd',
    noMyTrain: true,
    planned: () => busThenWalk({ metroCancelled: true }),
    // T-banan går inte att följa live: bara ResRobots markering från sökningen finns.
    respond: (url) => (url.includes('line=Tunnelbana') || (url.includes('action=trip&') && !url.includes('buss144')) ? null : trips({ bus: busOnTime(false), metro: metroOnTime })(url)),
    at: [['08:02', {}, { plan: { must: ['är inställd'] } }]],
    good: 'Säger direkt att T-banan är inställd och att man ska söka en ny resa.',
  },
  {
    id: 'promenad-kvar-efter-sista-delen',
    title: 'Av T-banan 08:46, 9 min promenad kvar till jobbet',
    noMyTrain: true,
    planned: () => busThenWalk(),
    respond: trips({ bus: busOnTime(true), metro: metroOnTime.map((s) => ({ ...s, passed: true })) }),
    at: [['08:50', {}, { plan: { must: ['Gå till Jobbet'], not: ['\nFramme\n'] } }]],
    good: 'Gå till Jobbet, framme 08:55. Inte Framme förrän promenaden är gjord.',
  }
);
