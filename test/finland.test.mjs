import test from 'node:test';
import assert from 'node:assert/strict';
import { digitransitBoard, digitransitHits, localStop, parseRailStations, railCode, searchRailStations, vrBoard } from '../lib/finland.mjs';

const toLocal = (iso) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(iso))
    .replace(' ', 'T');

const stations = parseRailStations([
  { stationName: 'Helsinki asema', stationShortCode: 'HKI', passengerTraffic: true, countryCode: 'FI', latitude: 60.17, longitude: 24.94 },
  { stationName: 'Turku asema', stationShortCode: 'TKU', passengerTraffic: true, countryCode: 'FI' },
  { stationName: 'Helsinki Kivihaka', stationShortCode: 'KHK', passengerTraffic: false, countryCode: 'FI' },
  { stationName: 'Tampere asema', stationShortCode: 'TPE', passengerTraffic: true, countryCode: 'FI' },
]);

test('VR-stationer: svenska namn och sökning på båda', () => {
  assert.equal(stations.length, 3);
  assert.equal(stations[0].sv, 'Helsingfors');
  assert.deepEqual(searchRailStations(stations, 'åbo'), [{ id: 'fit:TKU', name: 'Åbo (Turku)', place: 'Finland', modes: ['Tåg'] }]);
  assert.equal(searchRailStations(stations, 'Helsinki')[0].id, 'fit:HKI');
  assert.equal(searchRailStations(stations, 'Tammerf')[0].id, 'fit:TPE');
  assert.equal(railCode('fit:hki'), 'HKI');
  assert.equal(railCode('fit:'), '');
});

test('VR-tavlan: pendeltåg, fjärrtåg, försening och spår', () => {
  const byCode = Object.fromEntries(stations.map((s) => [s.code, s]));
  const row = (code, type, time, extra = {}) => ({ stationShortCode: code, type, scheduledTime: time, trainStopping: true, commercialStop: true, ...extra });
  const trains = [
    {
      trainNumber: 27,
      departureDate: '2026-12-01',
      trainType: 'IC',
      trainCategory: 'Long-distance',
      operatorShortCode: 'vr',
      timeTableRows: [row('HKI', 'DEPARTURE', '2026-12-01T09:00:00.000Z', { liveEstimateTime: '2026-12-01T09:04:00.000Z', commercialTrack: '7' }), row('TPE', 'ARRIVAL', '2026-12-01T10:40:00.000Z')],
    },
    {
      trainNumber: 8501,
      departureDate: '2026-12-01',
      trainType: 'HL',
      trainCategory: 'Commuter',
      commuterLineID: 'I',
      timeTableRows: [row('HKI', 'DEPARTURE', '2026-12-01T09:10:00.000Z'), row('XYZ', 'ARRIVAL', '2026-12-01T09:40:00.000Z')],
    },
    { trainNumber: 1, trainCategory: 'Cargo', timeTableRows: [row('HKI', 'DEPARTURE', '2026-12-01T09:05:00.000Z'), row('TKU', 'ARRIVAL', '2026-12-01T11:00:00.000Z')] },
  ];
  const rows = vrBoard(trains, 'HKI', 'departures', '2026-12-01T09:55', toLocal, byCode);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].line, 'IC 27');
  assert.equal(rows[0].destination, 'Tammerfors');
  assert.equal(rows[0].delayMinutes, 4);
  assert.equal(rows[0].track, 'Spår 7');
  assert.equal(rows[0].scheduledTime, '10:00'); // svensk tid
  assert.equal(rows[1].line, 'Pendeltåg I');
  assert.equal(rows[1].transportMode, 'commuter');
  assert.equal(rows[1].hasRealtime, false);
});

test('Digitransit: hållplats-id, tavla och sökträffar', () => {
  assert.deepEqual(localStop('fil:stop:HSL:1040129'), { kind: 'stop', id: 'HSL:1040129' });
  assert.equal(localStop('fil:bus:HSL:1'), null);
  const day = Date.parse('2026-12-01T00:00:00+02:00') / 1000;
  const data = {
    data: {
      stop: {
        name: 'Rautatientori',
        stoptimesWithoutPatterns: [
          { serviceDay: day, scheduledDeparture: 11 * 3600, realtimeDeparture: 11 * 3600 + 180, realtime: true, realtimeState: 'UPDATED', headsign: 'Kamppi', stop: { platformCode: 'B' }, trip: { gtfsId: 'HSL:1', route: { shortName: '55', mode: 'BUS', agency: { name: 'HSL' } } } },
          { serviceDay: day, scheduledDeparture: 11 * 3600 + 600, realtimeDeparture: 11 * 3600 + 600, realtime: true, realtimeState: 'CANCELED', headsign: 'Pasila', trip: { gtfsId: 'HSL:2', route: { shortName: '7', mode: 'TRAM' } } },
        ],
      },
    },
  };
  const rows = digitransitBoard(data, { kind: 'stop', id: 'HSL:1040129' }, 'departures', '2026-12-01T09:55', toLocal);
  assert.equal(rows[0].line, 'Buss 55');
  assert.equal(rows[0].scheduledTime, '10:00');
  assert.equal(rows[0].delayMinutes, 3);
  assert.equal(rows[0].track, 'Läge B');
  assert.equal(rows[1].status, 'cancelled');
  assert.equal(rows[1].transportMode, 'tram');
  const hits = digitransitHits(
    { features: [{ properties: { id: 'GTFS:HSL:1040129#H0303', name: 'Rautatientori', layer: 'stop', localadmin: 'Helsinki', addendum: { GTFS: { modes: ['BUS'] } } } }, { properties: { id: 'x', name: 'Rautatientori', layer: 'address' } }] },
    'rauta'
  );
  assert.deepEqual(hits, [{ id: 'fil:stop:HSL:1040129', name: 'Rautatientori', place: 'Helsinki, Finland', modes: ['Buss'] }]);
});
