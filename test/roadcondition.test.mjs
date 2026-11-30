import test from 'node:test';
import assert from 'node:assert/strict';
import { conditionAlong, parseRoadConditions } from '../lib/roadCondition.mjs';

const NOW = Date.parse('2026-12-01T07:00:00Z');
const item = (code, wkt, extra = {}) => ({ Id: `rc${code}`, ConditionCode: code, ConditionText: 'x', RoadNumber: 'Väg 73', Geometry: { WGS84: wkt }, ...extra });
const route = [
  { lat: 59.2, lon: 18.1 },
  { lat: 59.3, lon: 18.1 },
];

test('bara besvärligt väglag (kod 2–4) som gäller nu', () => {
  const list = parseRoadConditions(
    [
      item(1, 'LINESTRING (18.1 59.25, 18.1 59.26)'),
      item(4, 'LINESTRING (18.1 59.25, 18.1 59.26)', { Warning: ['Halka'] }),
      item(3, 'LINESTRING (18.1 59.25, 18.1 59.26)', { EndTime: '2026-12-01T06:00:00Z' }),
      item(2, 'LINESTRING (18.1 59.25, 18.1 59.26)', { Deleted: true }),
    ],
    NOW
  );
  assert.deepEqual(list.map((c) => c.code), [4]);
  assert.deepEqual(list[0].warnings, ['Halka']);
});

test('sämsta väglaget nära rutten vinner, långt bort räknas inte', () => {
  const list = parseRoadConditions(
    [
      item(2, 'LINESTRING (18.1005 59.25, 18.1005 59.26)'),
      item(4, 'MULTILINESTRING ((18.1 59.27, 18.1 59.28))'),
      item(4, 'LINESTRING (16.0 57.0, 16.0 57.1)', { Id: 'far' }),
    ],
    NOW
  );
  const c = conditionAlong(route, list);
  assert.equal(c.code, 4);
  assert.equal(c.line, undefined);
  assert.equal(conditionAlong([{ lat: 60, lon: 15 }, { lat: 60.1, lon: 15 }], list), null);
});
