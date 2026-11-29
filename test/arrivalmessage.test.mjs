import test from 'node:test';
import assert from 'node:assert/strict';
import { buildArrivalMessage } from '../lib/arrivalMessage.mjs';

const base = { train: 'SJ Snabbtåg 537', stop: 'Lund C', scheduled: '18:37' };

test('försenat tåg: väntad tid och minuter sent', () => {
  assert.equal(
    buildArrivalMessage({ ...base, expected: '18:42', delay: 5 }),
    'Jag är framme i Lund C 18:42 (5 min sent). Sitter på SJ Snabbtåg 537.'
  );
});

test('realtid utan försening säger i tid', () => {
  assert.equal(
    buildArrivalMessage({ ...base, expected: '18:37', delay: 0 }),
    'Jag är framme i Lund C 18:37 (i tid). Sitter på SJ Snabbtåg 537.'
  );
});

test('bara tidtabell: inget löfte om i tid', () => {
  assert.equal(buildArrivalMessage(base), 'Jag är framme i Lund C 18:37. Sitter på SJ Snabbtåg 537.');
});

test('engelska', () => {
  assert.equal(
    buildArrivalMessage({ ...base, expected: '18:42', delay: 5 }, 'en'),
    "I'll be at Lund C at 18:42 (5 min late). I'm on SJ Snabbtåg 537."
  );
});

import { pickupLink } from '../lib/arrivalMessage.mjs';

test('Hämta-länken sist i meddelandet, utan position', () => {
  const link = pickupLink({ number: '537', date: '2026-11-29', signature: 'Lu', stop: 'Lund C' });
  assert.equal(link, 'https://alltiditid.se/hamta?tag=537&datum=2026-11-29&till=Lu&n=Lund+C');
  assert.equal(
    buildArrivalMessage({ ...base, expected: '18:42', delay: 5, link }),
    `Jag är framme i Lund C 18:42 (5 min sent). Sitter på SJ Snabbtåg 537. Hämtar du? ${link}`
  );
  assert.equal(pickupLink({ number: 'x', date: '2026-11-29', signature: 'Lu', stop: 'Lund C' }), '');
});

import { pickupMeta } from '../lib/pickupMeta.mjs';

test('Hämta-länkens förhandsvisning har stationen men aldrig ett klockslag', () => {
  const m = pickupMeta(new URL('https://alltiditid.se/hamta?tag=537&datum=2026-11-29&till=Lu&n=Lund%20C'));
  assert.equal(m.title, 'Hämta vid Lund C | alltid i tid');
  assert.equal(m.ogTitle, 'Hämta vid Lund C: tåg 537 live');
  assert.ok(!/\d{2}:\d{2}/.test(JSON.stringify(m)));
  assert.equal(pickupMeta(new URL('https://alltiditid.se/hamta?tag=<x>')), null);
});
