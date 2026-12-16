import test from 'node:test';
import assert from 'node:assert/strict';
import { alertItems, lineMentioned, linesInText, readServiceAlerts } from '../lib/serviceAlerts.mjs';
import { legNotes } from '../lib/legNotes.mjs';

// Minsta protobuf-skrivare för testerna.
const enc = new TextEncoder();
const varint = (n) => {
  const out = [];
  let v = n;
  while (v >= 0x80) {
    out.push((v % 128) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v);
  return out;
};
const fieldV = (no, n) => [...varint(no * 8), ...varint(n)];
const fieldB = (no, bytes) => [...varint(no * 8 + 2), ...varint(bytes.length), ...bytes];
const str = (no, s) => fieldB(no, [...enc.encode(s)]);
const translated = (no, text, lang = 'sv') => fieldB(no, fieldB(1, [...str(1, text), ...str(2, lang)]));

const NOW = Date.parse('2026-12-09T08:00:00Z');
const sec = (ms) => Math.floor(ms / 1000);
function feed(alerts) {
  const entities = alerts.map(({ id, header, desc, start, end, severity = 3, effect = 0 }) =>
    fieldB(2, [
      ...str(1, id),
      ...fieldB(5, [
        ...fieldB(1, [...(start ? fieldV(1, sec(start)) : []), ...(end ? fieldV(2, sec(end)) : [])]),
        ...fieldB(5, str(2, '9011012017100000')),
        ...(effect ? fieldV(7, effect) : []),
        ...translated(10, header),
        ...(desc ? translated(11, desc) : []),
        ...fieldV(14, severity),
      ]),
    ])
  );
  return new Uint8Array([...fieldB(1, str(1, '2.0')), ...entities.flat()]);
}

test('ServiceAlerts läses: rubrik, text, period, svårighet', () => {
  const raw = readServiceAlerts(
    feed([
      { id: 'a1', header: 'Linje 171 och 172 omleds', desc: 'Vägarbete på Dalbyvägen. Hållplats Dalby kyrka trafikeras inte.', start: NOW - 3600_000, end: NOW + 3600_000, severity: 3 },
      { id: 'a2', header: 'Pågatåg ersätts av buss i helgen', start: NOW + 3 * 86400_000, end: NOW + 4 * 86400_000, severity: 4 },
      { id: 'a3', header: 'Gammal', start: NOW - 7200_000, end: NOW - 3600_000 },
    ])
  );
  assert.equal(raw.length, 3);
  assert.equal(raw[0].header, 'Linje 171 och 172 omleds');
  assert.deepEqual(raw[0].routes, ['9011012017100000']);
  const items = alertItems(raw, 'skane', 'Skånetrafiken', 'Skåne', NOW);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0].lines, ['Linje 171', 'Linje 172']);
  assert.equal(items[0].phase, 'now');
  assert.equal(items[0].from, 'Skånetrafiken');
  assert.equal(items[1].phase, 'planned');
  assert.equal(items[1].severity, 3);
  assert.deepEqual(items[1].lines, ['Pågatåg']);
});

test('linjer i texten och på tavlan', () => {
  assert.deepEqual(linesInText('Buss 5, 7 och 8 går inte via Centrum'), ['Buss 5', 'Buss 7', 'Buss 8']);
  assert.deepEqual(linesInText('Stadsbuss 3 försenad'), ['Buss 3']);
  assert.ok(lineMentioned(['Linje 171'], 'Buss 171'));
  assert.ok(!lineMentioned(['Linje 171'], 'Buss 17'));
  assert.ok(lineMentioned(['Buss 5'], 'Stadsbuss 5'));
  assert.ok(lineMentioned(['Pågatåg'], 'Pågatåg 1085'));
});

test('störningstexter på reseplanerarens delar', () => {
  const P = (name, time) => ({ name, time, date: '2026-12-09' });
  const trip = {
    depDate: '2026-12-09',
    legs: [
      { kind: 'walk', from: P('Hemma', '09:00'), to: P('Lund C', '09:05'), minutes: 5 },
      { kind: 'ride', mode: 'bus', line: 'Buss 171', agency: 'Skånetrafiken', from: P('Lund C', '09:10'), to: P('Dalby', '09:30'), minutes: 20, cancelled: false },
      { kind: 'ride', mode: 'subway', line: 'Tunnelbana 17', agency: 'SL', from: P('Slussen', '11:00'), to: P('Gullmarsplan', '11:05'), minutes: 5, cancelled: false },
      { kind: 'ride', mode: 'train', line: 'SJ Regional 535', agency: 'SJ', from: P('Hallsberg', '12:00'), to: P('Örebro C', '12:20'), minutes: 20, cancelled: false },
      { kind: 'ride', mode: 'bus', line: 'Buss 171', agency: 'SL', from: P('Skärholmen', '13:00'), to: P('Flemingsberg', '13:20'), minutes: 20, cancelled: false },
    ],
  };
  const items = [
    { id: 'r', from: 'Skånetrafiken', region: 'Skåne', title: 'Linje 171 och 172 omleds', text: '', lines: ['Linje 171', 'Linje 172'], stops: [], phase: 'now', severity: 2 },
    { id: 's', from: 'SL', title: 'Signalfel vid Gullmarsplan', text: '', lines: ['Gröna linjen 17', 'Gröna linjen 18'], stops: ['Gullmarsplan'], phase: 'now', severity: 3 },
    { id: 't', from: 'Trafikverket', title: 'Signalfel', text: '', lines: ['Tåg'], stops: ['Hallsberg', 'Örebro C'], phase: 'now', severity: 2 },
    { id: 'p', from: 'Trafikverket', title: 'Banarbete', text: '', lines: ['Tåg'], stops: ['Hallsberg'], start: Date.parse('2026-12-12T21:00:00Z'), phase: 'planned', severity: 2 },
  ];
  const out = legNotes(trip, items, { now: NOW });
  assert.equal(out.legs[0].notes, undefined);
  assert.deepEqual(out.legs[1].notes, [{ text: 'Linje 171 och 172 omleds', from: 'Skånetrafiken' }]);
  assert.deepEqual(out.legs[2].notes.map((n) => n.from), ['SL']);
  assert.deepEqual(out.legs[3].notes.map((n) => n.text), ['Signalfel']);
  // SL:s buss 171 är inte Skånetrafikens 171.
  assert.equal(out.legs[4].notes, undefined);
  assert.equal(legNotes(trip, [], { now: NOW }), trip);
});

test('störningstexter: stängd busshållplats i stan hamnar inte på tåget, och samma rubrik visas en gång', () => {
  const P = (name, time) => ({ name, time, date: '2026-12-09' });
  const trip = {
    depDate: '2026-12-09',
    legs: [
      { kind: 'ride', mode: 'train', line: 'Tåg 1504', agency: 'Skånetrafiken', from: P('Lund Centralstation', '09:10'), to: P('Helsingborg Centralstation', '10:00'), minutes: 50 },
      { kind: 'ride', mode: 'bus', line: 'Buss SE 10', agency: 'Skånetrafiken', from: P('Helsingborg Centralstation', '10:10'), to: P('Örkelljunga busstation', '11:00'), minutes: 50 },
    ],
  };
  const sk = (id, title, text) => ({ id, from: 'Skånetrafiken', region: 'Skåne', title, text, lines: [], stops: [], phase: 'now', severity: 2 });
  const items = [
    sk('1', 'Stängd hållplats', 'Hållplats Helsingborg Rådhuset är stängd.'),
    sk('2', 'Stängd hållplats', 'Lund Botulfsplatsen stängd på grund av arbete.'),
    sk('3', 'Stängd hållplats', 'Helsingborg C läge B är stängd.'),
    sk('4', 'Stängd hållplats', 'Helsingborg C läge C är stängd.'),
    sk('5', 'Spårarbete', 'Inga tåg mellan Lund C och Helsingborg C.'),
  ];
  const out = legNotes(trip, items, { now: NOW });
  assert.deepEqual(out.legs[0].notes.map((n) => n.text), ['Spårarbete']);
  assert.deepEqual(out.legs[1].notes.map((n) => n.text), ['Stängd hållplats']);
});

test('störningstexter: hela texten och hållplatsen följer med, så att raden kan öppnas', () => {
  const P = (name, time) => ({ name, time, date: '2026-12-09' });
  const trip = {
    depDate: '2026-12-09',
    legs: [{ kind: 'ride', mode: 'bus', line: 'Buss 144', agency: 'SL', from: P('Herrängsplan', '09:00'), to: P('Fruängen T-bana', '09:07'), minutes: 7 }],
  };
  const items = [
    {
      id: 'sl:1',
      from: 'SL',
      title: 'Hållplats flyttad Sockengränd',
      text: 'Hållplatsen Sockengränd är flyttad cirka 50 meter framåt på grund av arbete.',
      lines: ['Buss 144'],
      stops: ['Sockengränd'],
      phase: 'now',
      severity: 2,
    },
  ];
  const out = legNotes(trip, items, { now: NOW });
  assert.deepEqual(out.legs[0].notes, [
    {
      text: 'Hållplats flyttad Sockengränd',
      from: 'SL',
      detail: 'Hållplatsen Sockengränd är flyttad cirka 50 meter framåt på grund av arbete.',
      stops: ['Sockengränd'],
    },
  ]);
});
