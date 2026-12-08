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
