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
