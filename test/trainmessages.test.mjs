import test from 'node:test';
import assert from 'node:assert/strict';
import { messagesForStation, parseTrainMessages, shortText } from '../lib/trainMessages.mjs';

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
