import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesQuery, parseSlDeviations, parseVtSituations, phaseOf, railItems, slLineLabel, sortItems, weatherItems, whenText } from '../lib/disruptionsPage.mjs';
import { messagesForStation, parseOperativeEvents } from '../lib/trainMessages.mjs';

const NOW = Date.parse('2026-12-09T07:00:00Z'); // 08:00 i Stockholm, onsdag
const H = 3_600_000;

test('nu, planerat inom en vecka, annars bort', () => {
  assert.equal(phaseOf(NOW - H, NOW + H, NOW), 'now');
  assert.equal(phaseOf(NOW + 10 * 60_000, null, NOW), 'now');
  assert.equal(phaseOf(NOW + 24 * H, NOW + 30 * H, NOW), 'planned');
  assert.equal(phaseOf(NOW + 9 * 24 * H, null, NOW), '');
  assert.equal(phaseOf(NOW - 2 * H, NOW - H, NOW), '');
  assert.equal(phaseOf(null, null, NOW), 'now');
});

test('SL: linjer i appens form, svensk variant, planerat', () => {
  const list = parseSlDeviations(
    [
      {
        deviation_case_id: 11,
        publish: { from: '2026-12-09T06:00:00+01:00', upto: '2026-12-09T12:00:00+01:00' },
        priority: { importance_level: 2 },
        message_variants: [
          { header: 'Signal problems', details: 'x', language: 'en' },
          { header: 'Signalfel vid Gullmarsplan', details: 'Förseningar på gröna linjen. Vi beräknar att felet är åtgärdat 12.00.', language: 'sv' },
        ],
        scope: { lines: [{ designation: '17', transport_mode: 'METRO' }, { designation: '18', transport_mode: 'METRO' }], stop_areas: [{ name: 'Gullmarsplan' }] },
      },
      {
        deviation_case_id: 12,
        publish: { from: '2026-12-12T22:00:00+01:00', upto: '2026-12-14T05:00:00+01:00' },
        message_variants: [{ header: 'Pendeltåg ersätts av buss', details: '', language: 'sv' }],
        scope: { lines: [{ designation: '41', transport_mode: 'TRAIN' }] },
      },
      { deviation_case_id: 13, publish: { upto: '2026-12-01T00:00:00Z' }, message_variants: [{ header: 'Gammal', language: 'sv' }] },
    ],
    NOW
  );
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].lines, ['Gröna linjen 17', 'Gröna linjen 18']);
  assert.equal(list[0].title, 'Signalfel vid Gullmarsplan');
  assert.equal(list[0].severity, 3);
  assert.deepEqual(list[0].stops, ['Gullmarsplan']);
  assert.equal(list[1].phase, 'planned');
  assert.deepEqual(list[1].lines, ['Pendeltåg 41']);
  assert.equal(slLineLabel({ designation: '4', transport_mode: 'BUS' }), 'Buss 4');
});

test('Västtrafik: linjer och hållplatser', () => {
  const [s] = parseVtSituations(
    [
      {
        situationNumber: 'VT1',
        startTime: '2026-12-09T05:00:00+01:00',
        endTime: '2026-12-09T18:00:00+01:00',
        severity: 'high',
        title: 'Spårvagn 6 kör inte till Kortedala',
        description: 'På grund av ett fordonsfel.',
        affectedLines: [{ designation: '6', defaultTransportModeCode: 'tram' }],
        affectedStopPoints: [{ name: 'Kortedala torg' }, { name: 'Kortedala torg' }],
      },
    ],
    NOW
  );
  assert.deepEqual(s.lines, ['Spårvagn 6']);
  assert.deepEqual(s.stops, ['Kortedala torg']);
  assert.equal(s.severity, 3);
  assert.equal(s.from, 'Västtrafik');
});

test('Trafikverket: planerat banarbete syns på sidan men inte på tavlan', () => {
  const events = parseOperativeEvents(
    [
      {
        EventId: 'a',
        TrafficImpact: [
          {
            PublicMessage: { Header: 'Banarbete', Description: 'Inga tåg mellan Hallsberg och Örebro.', StartDateTime: '2026-12-11T22:00:00+01:00', EndDateTime: '2026-12-12T05:00:00+01:00' },
            SelectedSection: [{ SectionLocation: [{ Signature: 'Hpbg', Affected: true }, { Signature: 'Ör', Affected: true }] }],
          },
        ],
      },
      {
        EventId: 'b',
        TrafficImpact: [
          {
            PublicMessage: { Header: 'Signalfel', Description: 'Förseningar i Hallsberg.', StartDateTime: '2026-12-09T07:00:00+01:00', EndDateTime: '2026-12-09T10:00:00+01:00' },
            SelectedSection: [{ SectionLocation: [{ Signature: 'Hpbg' }] }],
          },
        ],
      },
    ],
    NOW,
    7 * 24 * H
  );
  assert.equal(events.length, 2);
  assert.deepEqual(messagesForStation(events, 'Hpbg', 2, NOW).map((m) => m.id), ['b:0']);
  const names = { Hpbg: 'Hallsberg', Ör: 'Örebro C' };
  const items = railItems(events, (s) => names[s] || '', NOW);
  const planned = items.find((i) => i.phase === 'planned');
  assert.deepEqual(planned.stops, ['Hallsberg', 'Örebro C']);
  assert.equal(whenText(planned, NOW), 'Från fre 11 dec 22:00 till i morgon 05:00'.replace('i morgon', 'lör 12 dec'));
  const now = items.find((i) => i.phase === 'now');
  assert.equal(whenText(now, NOW), 'Till 10:00');
});

test('SMHI, sortering och filter', () => {
  const w = weatherItems([{ id: 'w1', level: 2, text: 'Orange varning från SMHI: snöfall.', area: 'Västernorrlands län', start: NOW - H }], NOW);
  assert.deepEqual(w[0].stops, ['Västernorrlands län']);
  const sorted = sortItems([
    { id: '1', from: 'SL', title: 'B', text: '', lines: [], stops: [], phase: 'now', severity: 1 },
    { id: '2', from: 'SL', title: 'A', text: '', lines: [], stops: [], phase: 'now', severity: 3 },
  ]);
  assert.equal(sorted[0].id, '2');
  const item = { id: 'x', from: 'Trafikverket', title: 'Banarbete', text: 'Inga tåg', lines: ['Tåg'], stops: ['Örebro C'], phase: 'now', severity: 2 };
  assert.ok(matchesQuery(item, 'orebro'));
  assert.ok(matchesQuery(item, 'ÖREBRO banarbete'));
  assert.ok(!matchesQuery(item, 'Malmö'));
  assert.ok(matchesQuery(item, ''));
  assert.equal(whenText({ ...item }, NOW), 'Tills vidare');
});

import { bboxOf, isNear, placeFromStops, smartMatch, withNearStops } from '../lib/disruptionsPage.mjs';

const STOPS = [
  { name: 'Lund C', place: 'Lund', lat: 55.7056, lon: 13.1866, daily: 900 },
  { name: 'Malmö C', place: 'Malmö', lat: 55.6091, lon: 13.0007, daily: 1500 },
  { name: 'Hyllie', place: 'Malmö', lat: 55.5636, lon: 12.9759, daily: 400 },
  { name: 'Kiruna', place: 'Kiruna', lat: 67.8558, lon: 20.2253, daily: 20 },
];

test('smart filter: orten tar med störningar i närheten', () => {
  const lund = placeFromStops('lund', STOPS);
  assert.equal(lund.name, 'Lund');
  assert.ok(lund.nearStops.has('malmo c'));
  assert.ok(!lund.nearStops.has('kiruna'));
  // Järnvägen: Malmö C ligger 15 km från Lund.
  const rail = { id: 'r', from: 'Trafikverket', title: 'Signalfel', text: '', lines: ['Tåg'], stops: ['Malmö C'], pts: [[55.609, 13.001]], phase: 'now', severity: 2 };
  assert.ok(smartMatch(rail, 'Lund', lund));
  assert.ok(!smartMatch(rail, 'Kiruna', placeFromStops('Kiruna', STOPS)));
  // En hållplats utan läge i störningen, men känd i hållplatslistan.
  const bus = { id: 'b', from: 'Skånetrafiken', title: 'Omledning', text: '', lines: ['Buss 5'], stops: ['Hyllie'], phase: 'now', severity: 2 };
  assert.ok(isNear(bus, lund));
  // SMHI: punkten inne i varningens ytterkanter.
  const bbox = bboxOf({ type: 'Polygon', coordinates: [[[12.5, 55.3], [14.5, 55.3], [14.5, 56.5], [12.5, 56.5], [12.5, 55.3]]] });
  assert.deepEqual(bbox, [55.3, 12.5, 56.5, 14.5]);
  assert.ok(isNear({ ...bus, stops: [], bbox }, lund));
  assert.equal(placeFromStops('17', STOPS), null);
  assert.equal(withNearStops({ lat: 67.85, lon: 20.22 }, 'x', STOPS).nearStops.size, 1);
});

test('smart filter: linjer och trafikslag', () => {
  const green = { id: 'g', from: 'SL', title: 'Signalfel', text: '', lines: ['Gröna linjen 17', 'Gröna linjen 18'], stops: [], phase: 'now', severity: 2 };
  const bus40 = { id: 'b', from: 'SL', title: 'Omledning', text: '', lines: ['Buss 40'], stops: [], phase: 'now', severity: 2 };
  assert.ok(smartMatch(green, '17'));
  assert.ok(smartMatch(green, 'linje 17'));
  assert.ok(smartMatch(green, 'tunnelbanan'));
  assert.ok(smartMatch(green, 't-bana'));
  assert.ok(!smartMatch(bus40, '4'));
  assert.ok(smartMatch(bus40, 'buss 40'));
  assert.ok(smartMatch(bus40, 'bussar'));
  assert.ok(!smartMatch(bus40, 'tunnelbana'));
});
