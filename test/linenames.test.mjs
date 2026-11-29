import test from 'node:test';
import assert from 'node:assert/strict';
import { isRouteName, shortLineName, trackText } from '../lib/lineNames.mjs';

test('sträckor byts mot trafikslaget', () => {
  assert.equal(shortLineName('Lindängen-Södervärn-Malmö C-Västra hamnen', 'Buss'), 'Buss');
  assert.equal(shortLineName('Malmö - Veberöd - Sjöbo', 'Buss'), 'Buss');
  assert.equal(shortLineName('Ön-Hyllie-Jägesro-Malmö C-Östra hamnen', 'Buss'), 'Buss');
  assert.equal(shortLineName('Svågertorp-Södervärn-Malmö C-Ön', 'Buss'), 'Buss');
  assert.equal(shortLineName('Ø Kalmar - Växjö - Hässleholm - Malmö - København', 'Tåg'), 'Öresundståg');
  assert.equal(shortLineName('Ø Göteborg-Halmstad-Helsingborg-Malmö-Købe', 'Tåg'), 'Öresundståg');
});

test('vanliga linjenamn står kvar', () => {
  for (const n of ['Gröna linjen', 'X-tåget', 'Arlanda Express', 'Pågatågen', 'SJ Snabbtåg', 'Spårvagn']) {
    assert.equal(isRouteName(n), false, n);
    assert.equal(shortLineName(n, 'Buss'), n);
  }
});

test('spår och läge i samma form', () => {
  assert.equal(trackText('1b', 'train'), 'Spår 1b');
  assert.equal(trackText('Spår 4a', 'train'), 'Spår 4a');
  assert.equal(trackText('C', 'bus'), 'Läge C');
  assert.equal(trackText('', 'bus'), '');
});

test('trackText: platshållare som "x" blir inget spår', async () => {
  const { trackText } = await import('../lib/lineNames.mjs');
  assert.equal(trackText('x', 'train'), '');
  assert.equal(trackText('Spår x', 'train'), '');
  assert.equal(trackText('-', 'bus'), '');
  assert.equal(trackText('16b', 'train'), 'Spår 16b');
  assert.equal(trackText('A', 'bus'), 'Läge A');
});
