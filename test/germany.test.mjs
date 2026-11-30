import test from 'node:test';
import assert from 'node:assert/strict';
import { dbBoard, evaOf, knownStationHits, openBoardsRequest, stadaHits } from '../lib/germany.mjs';

// Tysk tid = svensk tid; testerna körs med TZ=Europe/Stockholm.
const toLocal = (iso) => {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

test('id och stationssökning', () => {
  assert.equal(evaOf('de:8002549'), '8002549');
  assert.equal(evaOf('de:x'), '');
  assert.deepEqual(knownStationHits('hamburg').map((h) => h.id), ['de:8002549']);
  assert.deepEqual(knownStationHits('Munchen').map((h) => h.name), ['München Hbf']);
  assert.deepEqual(knownStationHits('ham'), []);
  const stada = { result: [{ name: 'Hamburg-Harburg', evaNumbers: [{ number: 8000147, isMain: true }] }, { name: 'Berlin Hbf', evaNumbers: [{ number: 8011160 }] }] };
  assert.deepEqual(stadaHits(stada, 'hamburg-h').map((h) => h.id), ['de:8000147']);
});

test('frågan till OpenBoards', () => {
  const r = openBoardsRequest('8002549');
  assert.deepEqual(r.stopPlaceOrStation.evaNumbers, ['8002549']);
  assert.equal(r.timeWindow.entryCount, 40);
});

test('tavlan: ny tid, nytt spår, inställt, regionaltåg', () => {
  const json = {
    stopPlaces: [
      { evaNumber: '8002549', localizedNames: [{ language: 'deu', name: 'Hamburg Hbf' }] },
      { evaNumber: '8000261', localizedNames: [{ language: 'deu', name: 'München Hbf' }] },
      { evaNumber: '8000237', localizedNames: [{ language: 'deu', name: 'Lübeck Hbf' }] },
      { evaNumber: '8600626', localizedNames: [{ language: 'deu', name: 'København H' }] },
    ],
    departures: [
      {
        journeyId: 'j1', departureId: 'd1', evaNumber: '8002549',
        timeSchedule: '2026-12-01T10:00:00+01:00', time: '2026-12-01T10:07:00+01:00', timeType: 'PREVIEW',
        platformSchedule: { name: '13' }, platform: { name: '14' },
        transport: { type: 'HIGH_SPEED_TRAIN', category: 'ICE', journeyNumber: 1075 },
        journeyInfo: { destination: { evaNumber: '8000261' } },
      },
      {
        journeyId: 'j2', departureId: 'd2', evaNumber: '8002549',
        timeSchedule: '2026-12-01T10:10:00+01:00', time: '2026-12-01T10:10:00+01:00', timeType: 'SCHEDULE',
        platformSchedule: { name: '5' },
        transport: { type: 'REGIONAL_TRAIN', category: 'RE', journeyNumber: 21211, line: { name: 'RE8' } },
        journeyInfo: { destination: { evaNumber: '8000237' } },
      },
      {
        journeyId: 'j3', departureId: 'd3', evaNumber: '8002549', cancelled: true,
        timeSchedule: '2026-12-01T10:20:00+01:00', time: '2026-12-01T10:20:00+01:00', timeType: 'SCHEDULE',
        transport: { type: 'INTERCITY_TRAIN', category: 'EC', journeyNumber: 391 },
        journeyInfo: { destination: { evaNumber: '8000261' }, differingDestination: { evaNumber: '8600626' } },
      },
    ],
  };
  const rows = dbBoard(json, 'departures', '2026-12-01T09:55', toLocal);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].line, 'ICE 1075');
  assert.equal(rows[0].destination, 'München Hbf');
  assert.equal(rows[0].delayMinutes, 7);
  assert.equal(rows[0].track, 'Spår 14');
  assert.equal(rows[1].line, 'RE 8');
  assert.equal(rows[1].track, 'Spår 5');
  assert.equal(rows[1].hasRealtime, false);
  assert.equal(rows[2].status, 'cancelled');
  assert.equal(rows[2].destination, 'København H');
});
