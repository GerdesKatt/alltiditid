import test from 'node:test';
import assert from 'node:assert/strict';
import { overpassQuery, parseNobil, parseOverpass } from '../lib/carPark.mjs';

test('Overpass: pendlarparkering och laddning, närmast först', () => {
  assert.match(overpassQuery(59.2, 18.0), /park_ride/);
  const data = {
    elements: [
      { type: 'way', center: { lat: 59.2027, lon: 18.0 }, tags: { amenity: 'parking', park_ride: 'yes', name: 'Infartsparkering Väst', capacity: '120', fee: 'no' } },
      { type: 'node', lat: 59.2009, lon: 18.0, tags: { amenity: 'parking', park_ride: 'train' } },
      { type: 'node', lat: 59.201, lon: 18.001, tags: { amenity: 'charging_station', operator: 'Mer', capacity: '4' } },
    ],
  };
  const r = parseOverpass(data, 59.2, 18.0);
  assert.equal(r.parking.length, 2);
  assert.equal(r.parking[0].meters, 100);
  assert.deepEqual(r.parking[1], { name: 'Infartsparkering Väst', meters: 300, spaces: 120, free: true });
  assert.deepEqual(r.chargers, [{ name: 'Mer', meters: 120, points: 4 }]);
});

test('NOBIL: antal uttag och lediga', () => {
  const r = parseNobil(
    { chargerstations: [{ csmd: { name: 'Stationen', Position: '(59.201,18.0)', Number_charging_points: 6, Available_charging_points: 2 } }, { csmd: { name: 'Utan läge' } }] },
    59.2,
    18.0
  );
  assert.deepEqual(r, [{ name: 'Stationen', meters: 110, points: 6, available: 2 }]);
});
