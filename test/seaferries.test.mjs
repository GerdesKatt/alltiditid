import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCalls, operatorFor, portName, seaBoard, searchSeaPorts } from '../lib/seaFerries.mjs';

const toLocal = (iso) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(iso))
    .replace(' ', 'T');

// Formen på Digitraffics port call v1 (fältnamn som i det riktiga svaret, Mariehamn 29 nov 2026).
const call = (id, name, prev, next, area, type = 20) => ({
  portCallId: id,
  portToVisit: 'FIMHQ',
  prevPort: prev,
  nextPort: next,
  vesselName: name,
  vesselTypeCode: type,
  portAreaDetails: [{ eta: null, ata: null, etd: null, atd: null, ...area }],
});
const v1 = {
  dataUpdatedTime: '2026-11-29T19:54:00.076Z',
  portCalls: [
    call(3411286, 'VIKING CINDERELLA', 'SESTO', 'FIHEL', { eta: '2026-11-29T20:55:00.000Z', etd: '2026-11-29T21:00:00.000Z' }),
    call(3410156, 'GABRIELLA', 'FIHEL', 'SESTO', { eta: '2026-11-30T02:25:00.000Z', etd: '2026-11-30T02:30:00.000Z' }),
    // Lade ut 21:10 i stället för 21:00: tio minuter sen, visas två minuter till.
    call(3412558, 'SILJA SERENADE', 'SESTO', 'FIHEL', { eta: '2026-11-29T20:45:00.000Z', ata: '2026-11-29T20:50:00.000Z', etd: '2026-11-29T21:00:00.000Z', atd: '2026-11-29T21:10:00.000Z' }),
    // Gick för länge sedan.
    call(3410986, 'VIKING CINDERELLA', 'FIHEL', 'SESTO', { eta: '2026-11-29T02:25:00.000Z', ata: '2026-11-29T02:21:00.000Z', etd: '2026-11-29T02:30:00.000Z', atd: '2026-11-29T02:32:00.000Z' }),
    // Lastfartyg tas inte med.
    call(3399667, 'FINNBREEZE', 'SESTO', 'FIHEL', { etd: '2026-11-29T23:00:00.000Z' }, 40),
  ],
};
const now = Date.parse('2026-11-29T21:11:00.000Z');

test('avgångar från Mariehamn: bara passagerarfärjor, svensk tid, sortering', () => {
  const rows = seaBoard(v1, 'FIMHQ', 'departures', now, toLocal);
  assert.deepEqual(
    rows.map((r) => [r.destination, r.scheduledTime, r.estimatedTime]),
    [
      ['Helsingfors', '22:00', '22:10'],
      ['Stockholm', '03:30', '03:30'],
    ]
  );
  const late = rows[0];
  assert.equal(late.status, 'delayed');
  assert.equal(late.delayMinutes, 10);
  assert.equal(late.newTime, '22:10');
  assert.equal(late.line, 'Tallink Silja BÅT');
  assert.equal(late.deviation, 'M/S Silja Serenade • Har lagt ut');
  assert.equal(rows[1].operator, 'Viking Line');
  assert.equal(rows[1].hasRealtime, true);
  assert.equal(rows[1].transportMode, 'ferry');
  assert.equal(rows[1].expectedAt, '2026-11-30T03:30');
});

test('ankomster: varifrån fartyget kommer och om det har lagt till', () => {
  const rows = seaBoard(v1, 'FIMHQ', 'arrivals', Date.parse('2026-11-29T20:50:30.000Z'), toLocal);
  assert.deepEqual(
    rows.map((r) => [r.destination, r.estimatedTime, r.deviation]),
    [
      ['Stockholm', '21:50', 'M/S Silja Serenade • Har lagt till'],
      ['Stockholm', '21:55', 'M/S Viking Cinderella'],
      ['Helsingfors', '03:25', 'M/S Gabriella'],
    ]
  );
});

test('v2 (visits) läses i samma format, inställda markeras', () => {
  const calls = normalizeCalls([
    { visitId: 'FI20270101-001-1', vesselName: 'VIKING GRACE', portOfCall: 'FITKU', previousPortOfCall: 'FIMHQ', nextPortOfCall: 'SESTO', etd: '2027-01-02T07:00:00.000Z', status: 'Cancelled' },
    { visitId: 'FI20270101-002-1', vesselName: 'ANNIKA', portOfCall: 'FITKU', nextPortOfCall: 'SESTO', etd: '2027-01-02T08:00:00.000Z', status: 'Expected to Arrive' },
  ]);
  assert.equal(calls[0].passenger, true);
  assert.equal(calls[0].cancelled, true);
  // Utan typ i v2 räknas bara kända rederiers fartyg som färjor.
  assert.equal(calls[1].passenger, false);
  const rows = seaBoard(
    [{ visitId: 'x', vesselName: 'VIKING GRACE', portOfCall: 'FITKU', nextPortOfCall: 'SESTO', etd: '2027-01-02T07:00:00.000Z', status: 'Cancelled' }],
    'FITKU',
    'departures',
    Date.parse('2027-01-02T06:00:00.000Z'),
    toLocal
  );
  assert.equal(rows[0].status, 'cancelled');
  assert.equal(rows[0].destination, 'Stockholm');
});

test('sökning: hamnens namn på svenska och finska, rederier och Åland', () => {
  const names = (q) => searchSeaPorts(q).map((h) => h.name);
  assert.deepEqual(names('Helsingfors'), ['Helsingfors färjeterminal']);
  assert.deepEqual(names('turku'), ['Åbo färjeterminal']);
  assert.deepEqual(names('Åland'), ['Mariehamn färjeterminal']);
  assert.deepEqual(names('wasaline'), ['Vasa färjeterminal']);
  assert.deepEqual(names('Sundbyberg'), []);
  assert.deepEqual(names('ab'), []);
  assert.deepEqual(searchSeaPorts('Mariehamn')[0], { id: 'uf:FIMHQ', name: 'Mariehamn färjeterminal', place: 'Åland', modes: ['Färja'] });
});

test('rederi och hamnnamn', () => {
  assert.equal(operatorFor('VIKING GLORY'), 'Viking Line');
  assert.equal(operatorFor('BALTIC QUEEN'), 'Tallink Silja');
  assert.equal(operatorFor('FINNSTAR'), 'Finnlines');
  assert.equal(operatorFor('OKÄND'), '');
  assert.equal(portName('EETLL'), 'Tallinn');
  assert.equal(portName('XXABC'), 'XXABC');
});

test('Helsingfors: Viking och Silja mot Mariehamn går vidare till Stockholm', () => {
  const data = {
    portCalls: [
      { portCallId: 9, portToVisit: 'FIHEL', prevPort: 'FIMHQ', nextPort: 'FIMHQ', vesselName: 'Viking Cinderella', vesselTypeCode: 20, portAreaDetails: [{ eta: '2026-11-30T08:10:00.000Z', etd: '2026-11-30T15:00:00.000Z' }] },
      { portCallId: 10, portToVisit: 'FIHEL', prevPort: 'EETLL', nextPort: 'EETLL', vesselName: 'Megastar', vesselTypeCode: 20, portAreaDetails: [{ eta: '2026-11-30T07:30:00.000Z', etd: '2026-11-30T08:30:00.000Z' }] },
    ],
  };
  const rows = seaBoard(data, 'FIHEL', 'departures', Date.parse('2026-11-30T07:00:00.000Z'), toLocal);
  assert.deepEqual(rows.map((r) => [r.destination, r.viaStops, r.scheduledTime]), [
    ['Tallinn', [], '09:30'],
    ['Stockholm', ['Mariehamn'], '16:00'],
  ]);
});
