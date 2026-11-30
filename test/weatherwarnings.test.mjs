import test from 'node:test';
import assert from 'node:assert/strict';
import { activeWarnings, inGeometry, warningsAt } from '../lib/weatherWarnings.mjs';

const NOW = Date.parse('2026-12-01T07:00:00Z');
const square = { type: 'Polygon', coordinates: [[[17, 59], [19, 59], [19, 60.5], [17, 60.5], [17, 59]]] };
const area = (id, code, extra = {}) => ({
  id,
  approximateStart: '2026-12-01T05:00:00.000Z',
  warningLevel: { sv: { YELLOW: 'Gul', ORANGE: 'Orange', MESSAGE: 'Meddelande' }[code], en: 'Yellow', code },
  eventDescription: { sv: 'Snöfall', en: 'Snowfall' },
  area: { type: 'Feature', geometry: square },
  ...extra,
});

test('gula och orange varningar som gäller nu, inte meddelanden eller gamla', () => {
  const list = activeWarnings(
    [
      { id: 1, event: { sv: 'Snö' }, warningAreas: [area(10, 'YELLOW'), area(11, 'MESSAGE'), area(12, 'ORANGE', { eventDescription: { sv: 'Mycket snö' } })] },
      { id: 2, warningAreas: [area(20, 'YELLOW', { approximateEnd: '2026-12-01T06:00:00.000Z' })] },
      { id: 3, warningAreas: [area(30, 'YELLOW', { approximateStart: '2026-12-02T07:00:00.000Z' })] },
    ],
    NOW
  );
  assert.deepEqual(list.map((w) => w.id), ['10', '12']);
  assert.match(list[0].text, /^Gul varning från SMHI: snöfall\./);
});

test('bara där hållplatsen ligger, allvarligast först', () => {
  const list = activeWarnings([{ id: 1, warningAreas: [area(10, 'YELLOW'), area(12, 'ORANGE')] }], NOW);
  assert.equal(inGeometry(59.33, 18.06, square), true);
  assert.equal(inGeometry(57.7, 11.97, square), false);
  assert.deepEqual(warningsAt(list, 59.33, 18.06).map((w) => w.id), ['12', '10']);
  assert.deepEqual(warningsAt(list, 57.7, 11.97), []);
  assert.equal(warningsAt(list, 59.33, 18.06)[0].geometry, undefined);
});
