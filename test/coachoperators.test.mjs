// Fjärrbussarna: sök på bolaget ("Flixbus", "Bus4You") och bolagets namn på raden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { coachBrand, coachOperatorFor, isCoachOperator, searchCoachOperators } from '../lib/coachOperators.mjs';

register('./support/tsx-loader.mjs', import.meta.url);
const { rowLineName } = await import('../lib/lineFormat.ts');

test('coachOperatorFor: bolagets namn i olika stavningar', () => {
  assert.equal(coachOperatorFor('Flixbus')?.key, 'flixbus');
  assert.equal(coachOperatorFor('flix bus')?.key, 'flixbus');
  assert.equal(coachOperatorFor('Bus4You')?.key, 'bus4you');
  assert.equal(coachOperatorFor('bus 4 you')?.key, 'bus4you');
  assert.equal(coachOperatorFor('Vy Bus4You')?.key, 'bus4you');
  assert.equal(coachOperatorFor('flygbussarna')?.key, 'flygbussarna');
  assert.equal(coachOperatorFor('Härjedalingen')?.key, 'harjedalingen');
  assert.equal(coachOperatorFor('snälltåget')?.key, 'snalltaget');
  // Början av namnet räcker från fem tecken.
  assert.equal(coachOperatorFor('flygb')?.key, 'flygbussarna');
});

test('coachOperatorFor: vanliga ortnamn träffar inte', () => {
  for (const q of ['Flen', 'Malmö', 'Mora', 'Vy', 'Buss', 'Stockholm', 'Fl', 'Vy Buss']) {
    assert.equal(coachOperatorFor(q), null, q);
  }
});

test('searchCoachOperators: hållplatserna som sökträffar, bolaget som ort', () => {
  const hits = searchCoachOperators('Bus4You');
  assert.ok(hits.length >= 4);
  assert.equal(hits[0].name, 'Stockholm Cityterminalen');
  assert.equal(hits[0].place, 'Vy bus4you stannar här');
  assert.deepEqual(hits[0].modes, ['Buss']);
  assert.ok(hits.every((h) => /^7400\d{5}$/.test(h.id)));
  assert.deepEqual(searchCoachOperators('Malmö'), []);
  assert.equal(searchCoachOperators('snälltåget')[0].modes[0], 'Tåg');
});

test('isCoachOperator och coachBrand: bolagens namn i Trafiklabs data', () => {
  assert.equal(coachBrand('FlixBus Sverige AB'), 'FlixBus');
  assert.equal(coachBrand('Flixbus'), 'FlixBus');
  assert.equal(coachBrand('Vy bus4you'), 'Vy bus4you');
  assert.equal(coachBrand('Vy flygbussarna'), 'Flygbussarna');
  assert.equal(isCoachOperator('Vy Buss AB'), false);
  assert.equal(isCoachOperator('Nobina Sverige AB'), false);
  assert.equal(coachBrand(''), '');
});

test('rowLineName: fjärrbussen heter bolaget, inte "Buss"', () => {
  assert.equal(rowLineName({ line: 'Buss 690', transportMode: 'bus', operator: 'FlixBus Sverige AB' }, '690'), 'FlixBus');
  assert.equal(rowLineName({ line: 'Expressbuss buss 690', transportMode: 'bus', operator: 'Flixbus' }, '690'), 'FlixBus');
  assert.equal(
    rowLineName({ line: '850 Oslo - Arlanda - Stockholm', transportMode: 'bus', operator: 'Vy bus4you' }, '850'),
    'Vy bus4you'
  );
  assert.equal(rowLineName({ line: 'Tåg 3940', transportMode: 'train', operator: 'Snälltåget' }, '3940'), 'Snälltåget');
  // Egna linjenamn står kvar.
  assert.equal(rowLineName({ line: 'Härjedalingen 150', transportMode: 'bus', operator: 'Härjedalingen' }, '150'), 'Härjedalingen');
  // Vanliga bussar som förut.
  assert.equal(rowLineName({ line: 'Buss 4', transportMode: 'bus', operator: 'Nobina Sverige AB' }, '4'), 'Buss');
});
