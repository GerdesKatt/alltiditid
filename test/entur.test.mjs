import test from 'node:test';
import assert from 'node:assert/strict';
import { enturBoard, enturBoardQuery, enturHits, enturStopId } from '../lib/entur.mjs';

const toLocal = (iso) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(iso))
    .replace(' ', 'T');

const call = (aimed, expected, extra = {}) => ({
  aimedDepartureTime: aimed,
  expectedDepartureTime: expected,
  realtime: true,
  cancellation: false,
  quay: { publicCode: '4' },
  destinationDisplay: { frontText: 'Lillehammer' },
  serviceJourney: { id: 'VYG:ServiceJourney:1', transportMode: 'rail', line: { publicCode: 'R10', transportMode: 'rail', authority: { name: 'Vy' } } },
  situations: [],
  ...extra,
});

test('id: bara Entur-hållplatser', () => {
  assert.equal(enturStopId('no:NSR:StopPlace:337'), 'NSR:StopPlace:337');
  assert.equal(enturStopId('no:NSR:Quay:1'), '');
  assert.equal(enturStopId('740000001'), '');
  assert.equal(enturBoardQuery('NSR:StopPlace:337', 'arrivals').variables.ad, 'arrivals');
});

test('tavlan: linje, spår, försening, inställd och norsk störningstext', () => {
  const data = {
    data: {
      stopPlace: {
        name: 'Oslo S',
        estimatedCalls: [
          call('2026-12-01T10:00:00+01:00', '2026-12-01T10:06:00+01:00'),
          call('2026-12-01T10:10:00+01:00', '2026-12-01T10:10:00+01:00', {
            cancellation: true,
            situations: [{ summary: [{ value: 'Signal failure', language: 'en' }, { value: 'Signalfeil', language: 'no' }] }],
          }),
          call('2026-12-01T09:00:00+01:00', '2026-12-01T09:00:00+01:00'),
          call('2026-12-01T10:20:00+01:00', '2026-12-01T10:20:00+01:00', {
            quay: null,
            serviceJourney: { id: 'b', transportMode: 'bus', line: { publicCode: '31', authority: { name: 'Ruter' } } },
            destinationDisplay: { frontText: 'Tonsenhagen' },
          }),
        ],
      },
    },
  };
  const rows = enturBoard(data, 'departures', '2026-12-01T09:55', toLocal);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].line, 'Tåg R10');
  assert.equal(rows[0].track, 'Spår 4');
  assert.equal(rows[0].delayMinutes, 6);
  assert.equal(rows[0].status, 'delayed');
  assert.equal(rows[0].newTime, '10:06');
  assert.equal(rows[0].transportMode, 'train');
  assert.equal(rows[1].status, 'cancelled');
  assert.equal(rows[1].deviation, 'Signalfeil');
  assert.equal(rows[2].line, 'Buss 31');
  assert.equal(rows[2].operator, 'Ruter');
  assert.equal(rows[2].track, '');
  assert.deepEqual(enturBoard({}, 'departures', '2026-12-01T09:55', toLocal), []);
});

test('sökträffar: bara norska hållplatser som börjar som sökningen', () => {
  const geo = {
    features: [
      { properties: { id: 'NSR:StopPlace:337', names: { default: 'Oslo S' }, layer: 'stopPlace', address: { locality: 'Oslo', countryCode: 'no' }, transportModes: [{ mode: 'rail' }, { mode: 'bus' }] } },
      { properties: { id: 'NSR:StopPlace:9', names: { default: 'Lysaker' }, address: { countryCode: 'no' } } },
      { properties: { id: 'NSR:StopPlace:10', names: { default: 'Oslo bussterminal' }, address: { countryCode: 'se' } } },
      { properties: { id: 'KVE:PostalAddress:1', names: { default: 'Oslogata 1' } } },
    ],
  };
  const hits = enturHits(geo, 'oslo');
  assert.deepEqual(hits, [{ id: 'no:NSR:StopPlace:337', name: 'Oslo S', place: 'Oslo, Norge', modes: ['Tåg', 'Buss'] }]);
  assert.deepEqual(enturHits(geo, 'os'), []);
});
