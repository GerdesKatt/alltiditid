import test from 'node:test';
import assert from 'node:assert/strict';
import { messagesForStation, parseOperativeEvents, parseTrainMessages, shortText } from '../lib/trainMessages.mjs';

const NOW = Date.parse('2026-12-01T07:00:00Z');

test('läser både TrafficImpact och äldre AffectedLocation', () => {
  const list = parseTrainMessages(
    [
      {
        EventId: '1',
        Header: 'Signalfel',
        ExternalDescription: 'Signalfel mellan Hallsberg och Örebro. Förseningar kan förekomma.',
        ReasonCode: [{ Code: 'ISA', Description: 'signalfel' }],
        TrafficImpact: [{ AffectedLocation: [{ LocationSignature: 'Hpbg' }, { LocationSignature: 'Ör' }] }],
        StartDateTime: '2026-12-01T06:00:00',
      },
      { EventId: '2', Header: 'Banarbete', AffectedLocation: ['Cst'], StartDateTime: '2026-12-01T05:00:00' },
      { EventId: '3', Header: 'Gammalt', AffectedLocation: ['Cst'], PrognosticatedEndDateTimeTrafficImpact: '2026-12-01T06:00:00Z' },
      { EventId: '4', Header: 'Raderat', AffectedLocation: ['Cst'], Deleted: true },
    ],
    NOW
  );
  assert.deepEqual(list.map((m) => m.id), ['1', '2']);
  assert.equal(list[0].reason, 'signalfel');
  assert.deepEqual(messagesForStation(list, 'ör').map((m) => m.id), ['1']);
  assert.equal(messagesForStation(list, 'Cst')[0].text, 'Banarbete');
  assert.deepEqual(messagesForStation(list, ''), []);
});

test('lång text kortas vid ett meningsslut', () => {
  const long = `${'Första meningen är ganska lång och säger mycket. '.repeat(4)}Sista biten som inte får plats någonstans alls här.`;
  const t = shortText(long, 120);
  assert.ok(t.length <= 120);
  assert.ok(t.endsWith('.'));
});

// Svar i OperativeEvent-form (namespace ols.open), som ersatt TrainMessage.
const OPERATIVE = [
  {
    EventId: 'e1',
    TrafficImpact: [
      {
        PublicMessage: {
          Header: 'Signalfel',
          Description: 'Signalfel i Hallsberg: Förseningar kan förekomma mellan Hallsberg och Örebro.',
          StartDateTime: '2026-12-01T06:00:00.000+01:00',
          EndDateTime: '2026-12-01T10:00:00.000+01:00',
        },
        SelectedSection: [
          {
            OperatingLevel: 3,
            SectionLocation: [
              { Signature: 'Hpbg', Affected: true },
              { Signature: 'Ör', Affected: true },
              { Signature: 'Kä', Affected: false },
            ],
          },
        ],
      },
      { PublicMessage: { Header: 'Utan text' }, SelectedSection: [{ SectionLocation: [{ Signature: 'Cst', Affected: true }] }] },
    ],
  },
  {
    EventId: 'e2',
    TrafficImpact: [
      {
        PublicMessage: { Header: 'Slut', Description: 'Redan över.', EndDateTime: '2026-12-01T06:30:00Z' },
        SelectedSection: [{ SectionLocation: [{ Signature: 'Cst', Affected: true }] }],
      },
    ],
  },
  {
    EventId: 'e3',
    TrafficImpact: [
      {
        PublicMessage: { Header: 'Senare', Description: 'Banarbete i natt.', StartDateTime: '2026-12-01T22:00:00Z' },
        SelectedSection: [{ SectionLocation: [{ Signature: 'Cst', Affected: true }] }],
      },
    ],
  },
  { EventId: 'e4', Deleted: true, TrafficImpact: [{ PublicMessage: { Description: 'Raderad' }, SelectedSection: [{ SectionLocation: [{ Signature: 'Cst' }] }] }] },
  {
    TrafficImpact: {
      PublicMessage: { Header: 'Spårfel', Description: 'Spårfel vid Stockholm C.' },
      SelectedSection: { SectionLocation: { Signature: 'Cst', Affected: true } },
    },
  },
];

test('OperativeEvent: läser PublicMessage och påverkade platser', () => {
  const list = parseOperativeEvents(OPERATIVE, NOW);
  assert.deepEqual(list.map((m) => m.header), ['Signalfel', 'Spårfel']);
  assert.equal(list[0].id, 'e1:0');
  assert.deepEqual(list[0].signatures, ['Hpbg', 'Ör']);
  assert.equal(list[0].end, Date.parse('2026-12-01T10:00:00.000+01:00'));
  assert.deepEqual(messagesForStation(list, 'ör').map((m) => m.id), ['e1:0']);
  assert.deepEqual(messagesForStation(list, 'Kä'), []);
  assert.equal(messagesForStation(list, 'Cst')[0].text, 'Spårfel vid Stockholm C.');
});

test('OperativeEvent: tom eller trasig indata ger tom lista', () => {
  assert.deepEqual(parseOperativeEvents(null, NOW), []);
  assert.deepEqual(parseOperativeEvents([null, {}, { TrafficImpact: [null] }], NOW), []);
});
