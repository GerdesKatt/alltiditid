// Störningsbänken som test: de riktiga korten (Min resa, Mitt tåg) får påhittad Trafikverket-data
// för stopp, inställt, kortad resa, ersättningsbuss, missat byte och nere flöde. Se scripts/simulera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../scripts/simulera/run.mjs';

test('korten säger rätt vid störningar på tåget', async () => {
  const results = await simulate('', () => {});
  const bad = results.filter((r) => r.problems.length).map((r) => `${r.id} ${r.at}: ${r.problems.join('; ')}`);
  assert.deepEqual(bad, []);
  assert.ok(results.length >= 16);
});
