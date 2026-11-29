import test from 'node:test';
import assert from 'node:assert/strict';
import { stationByName, stationKey } from '../lib/carInstead.mjs';

const list = [
  { name: 'Malmö Centralstation', lat: 55.609, lon: 13.0, daily: 500 },
  { name: 'Malmö Hyllie', lat: 55.56, lon: 12.97, daily: 300 },
  { name: 'Lund C', lat: 55.705, lon: 13.187, daily: 200 },
  { name: 'Lund Centralstation', lat: 55.706, lon: 13.187, daily: 900 },
  { name: 'Hallsberg station', lat: 59.06, lon: 15.11, daily: 50 },
];

test('tavlans "Malmö C" hittar "Malmö Centralstation" i hållplatslistan', () => {
  assert.equal(stationByName(list, 'Malmö C')?.name, 'Malmö Centralstation');
  assert.equal(stationByName(list, 'Malmö central')?.name, 'Malmö Centralstation');
});

test('exakt samma namn går före ett större alias', () => {
  assert.equal(stationByName(list, 'Lund C')?.name, 'Lund C');
});

test('"station" i namnet spelar ingen roll, men en annan station träffas inte', () => {
  assert.equal(stationByName(list, 'Hallsberg')?.name, 'Hallsberg station');
  assert.equal(stationByName(list, 'Malmö'), null);
  assert.equal(stationByName(list, 'Göteborg C'), null);
});

test('stationKey', () => {
  assert.equal(stationKey('Stockholm Centralstation'), 'stockholm c');
  assert.equal(stationKey('Stockholm C'), 'stockholm c');
  assert.equal(stationKey('Uppsala centralen'), 'uppsala c');
});
