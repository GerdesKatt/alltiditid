// Ersättning att söka: sista dag, belopp för flyg, listan i webbläsaren och uppgifterna till formuläret.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  airportKm,
  claimDeadline,
  claimFacts,
  claimHeadline,
  claimRight,
  daysLeft,
  dropEstimate,
  finishClaim,
  flightClaim,
  flightRights,
  keepClaim,
  lateText,
  openClaims,
  pruneClaims,
  shortDate,
  transitClaim,
} from '../lib/claims.mjs';

const spots = JSON.parse(readFileSync(new URL('../public/flygplatser.json', import.meta.url), 'utf8'));
const train = { id: 'tag|535|2026-12-24', date: '2026-12-24', what: 'SJ Snabbtåg 535', to: 'Malmö C', sched: '17:40', actual: '18:52', late: 72, long: true, company: 'SJ', url: 'https://www.sj.se/' };

test('sista dagen är två månader efter resan, också i slutet av en månad', () => {
  assert.equal(claimDeadline('2026-12-24'), '2027-02-24');
  assert.equal(claimDeadline('2026-12-31'), '2027-02-28');
  assert.equal(claimDeadline('2027-12-31'), '2028-02-29');
  assert.equal(claimDeadline('2026-11-05'), '2027-01-05');
  assert.equal(claimDeadline('skräp'), '');
  assert.equal(shortDate('2027-02-24'), '24 feb');
  assert.equal(daysLeft({ deadline: '2027-02-24' }, '2027-02-20'), 4);
});

test('tåg: andelen följer sträckan, och för små förseningar ger inget krav', () => {
  assert.equal(transitClaim(train).share, 25);
  assert.equal(transitClaim({ ...train, long: false }).share, 100);
  assert.equal(transitClaim({ ...train, late: 59 }), null);
  assert.equal(transitClaim({ ...train, long: false, late: 19 }), null);
  assert.equal(transitClaim({ ...train, long: false, late: 20 }).share, 50);
});

test('inställt tåg: pengar tillbaka eller ersättning, aldrig ett löfte', () => {
  const c = transitClaim({ ...train, cancelled: true, long: false });
  assert.equal(c.late, 0);
  assert.match(claimHeadline(c), /^Inställt till Malmö C$/);
  assert.match(claimRight(c), /minst 20 min sent.*kan du ha rätt till 50–100 %/);
  assert.match(claimRight(transitClaim({ ...train, cancelled: true })), /minst 60 min sent.*25–50 %/);
});

test('flygets belopp följer avståndet och om flyget går inom EU', () => {
  assert.ok(Math.abs(airportKm(spots.ARN, spots.LHR) - 1460) < 40);
  assert.equal(flightRights(spots.ARN, spots.GOT).euro, 250);
  assert.equal(flightRights(spots.ARN, spots.AGP).euro, 400);
  // Över 350 mil men inom EU: 400, inte 600.
  assert.ok(airportKm(spots.ARN, spots.LPA) > 3500);
  assert.equal(flightRights(spots.ARN, spots.LPA).euro, 400);
  assert.equal(flightRights(spots.ARN, spots.BKK).euro, 600);
  // Okänd destination: inget belopp, men rätten finns.
  assert.equal(flightRights(spots.ARN, undefined).euro, 0);
  // Svalbard står utanför, och okänd avreseort ger inget.
  assert.equal(flightRights(spots.LYR, spots.OSL), null);
  assert.equal(flightRights(undefined, spots.OSL), null);
});

const flight = (extra) => ({ id: 'flyg|SK1', date: '2026-12-24', what: 'SK1', from: 'Arlanda', to: 'Bangkok', sched: '14:20', actual: '17:35', url: 'https://x.se', ...extra });

test('flyg: från tre timmar, halva beloppet på långa flyg som är 3–4 timmar sena', () => {
  const far = flightRights(spots.ARN, spots.BKK);
  assert.equal(flightClaim(flight({ rights: far, late: 179 })), null);
  assert.equal(flightClaim(flight({ rights: far, late: 195 })).euro, 300);
  assert.equal(flightClaim(flight({ rights: far, late: 240 })).euro, 600);
  assert.equal(flightClaim(flight({ rights: far, cancelled: true })).euro, 600);
  assert.equal(flightClaim(flight({ rights: null, late: 300 })), null);
});

test('sen avgång är inte sen ankomst: texten säger det', () => {
  const rights = flightRights(spots.ARN, spots.GOT);
  const dep = flightClaim(flight({ rights, late: 200 }));
  assert.equal(claimHeadline(dep), 'Gick 3 tim 20 min sent');
  assert.match(claimRight(dep), /^Kommer du också fram minst 3 timmar sent/);
  const waiting = flightClaim(flight({ rights, late: 200, estimated: true }));
  assert.equal(claimHeadline(waiting), 'Väntas gå 3 tim 20 min sent');
  assert.match(claimFacts(waiting), /Ny avgångstid: 17:35/);
  const arr = flightClaim(flight({ rights, late: 200, atArrival: true }));
  assert.equal(claimRight(arr), 'Du kan ha rätt till 250 euro.');
  assert.match(claimFacts(dep), /Planerad avgång: 14:20\nVerklig avgång: 17:35/);
  assert.equal(lateText(180), '3 tim');
  assert.equal(lateText(72), '72 min');
});

test('uppgifterna till formuläret: bara det vi vet', () => {
  assert.equal(
    claimFacts(transitClaim({ ...train, reason: 'Signalfel' })),
    'Resa: SJ Snabbtåg 535\nDatum: 2026-12-24\nTill: Malmö C\nPlanerad ankomst: 17:40\nVerklig ankomst: 18:52\nFörsening: 72 min\nOrsak enligt trafikinformationen: Signalfel'
  );
  assert.ok(!/ankomst: \n|undefined/.test(claimFacts(transitClaim({ ...train, actual: '', estimated: true }))));
});

test('listan: uppdateras, sorteras på sista dag, och ett sökt krav kommer inte tillbaka', () => {
  const a = transitClaim(train);
  const b = transitClaim({ ...train, id: 'b', date: '2026-12-01' });
  let list = keepClaim(keepClaim([], a), b);
  assert.deepEqual(openClaims(list, '2026-12-24').map((c) => c.id), ['b', a.id]);
  assert.deepEqual(openClaims(list, '2026-12-24', ['b']).map((c) => c.id), [a.id]);
  list = keepClaim(list, { ...a, late: 130, share: 50 });
  assert.equal(list.length, 2);
  assert.equal(list[0].share, 50);
  list = finishClaim(list, a.id);
  assert.deepEqual(Object.keys(list[0]).sort(), ['deadline', 'done', 'id']);
  list = keepClaim(list, a);
  assert.deepEqual(openClaims(list, '2026-12-24').map((c) => c.id), ['b']);
  // Sista dagen räknas med, dagen efter är det borta.
  assert.equal(openClaims(list, '2027-02-01').length, 1);
  assert.equal(pruneClaims(list, '2027-02-02').length, 1);
  assert.deepEqual(pruneClaims('trasigt', '2027-01-01'), []);
});

test('prognosen stryks när tåget tar igen, men inte en uppmätt försening', () => {
  const guess = transitClaim({ ...train, estimated: true, actual: '' });
  assert.match(claimHeadline(guess), /^Väntas bli 72 min sent/);
  assert.equal(dropEstimate([guess], guess.id).length, 0);
  assert.equal(dropEstimate([transitClaim(train)], train.id).length, 1);
});
