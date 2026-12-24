import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultYear, keepTrip, passLine, passText, passYears, tripFromPlan, tripsFromReceipts, validTrips, yearPass } from '../lib/yearPass.mjs';

const trip = (over) => ({ id: over.id || `x${over.date}${over.what}`, date: '2026-12-01', kind: 'train', what: '535', from: '', to: '', late: 0, cancelled: false, ...over });
const P = (name, time, rtTime = '') => ({ name, time, rtTime, track: '', date: '2026-12-08' });
const ride = (over) => ({ kind: 'ride', mode: 'train', line: 'Snabbtåg 535', trainNumber: '535', direction: '', from: P('Stockholm Centralstation', '13:25'), to: P('Malmö Centralstation', '17:55'), minutes: 270, cancelled: false, ...over });
const plan = (legs) => ({ dep: '13:25', arr: '17:55', depDate: '2026-12-08', arrDate: '2026-12-08', minutes: 270, changes: 0, legs });
const at = (hhmm) => new Date(2026, 11, 8, ...hhmm.split(':').map(Number)).getTime();

test('årets siffror: i tid är högst 2 min, okänd ankomst är varken eller', () => {
  const p = yearPass([trip({ id: 'a', late: 2 }), trip({ id: 'b', late: 32, to: 'Malmö C' }), trip({ id: 'c', late: null, to: 'Malmö C' }), trip({ id: 'd', late: null, cancelled: true }), trip({ id: 'e', date: '2025-12-01' })], '2026');
  assert.deepEqual([p.trips, p.known, p.onTime, p.lateMinutes, p.cancelled], [3, 2, 1, 32, 1]);
  assert.equal(p.worst.late, 32);
  assert.deepEqual(p.places, [{ name: 'Malmö C', n: 2 }]);
});

test('inget pass utan en genomförd resa', () => {
  assert.equal(yearPass([], '2026'), null);
  assert.equal(yearPass([trip({ cancelled: true })], '2026'), null);
  assert.deepEqual(passYears([trip({ cancelled: true })]), []);
});

test('gamla kvitton räknas en gång, även när tåget sparats på nytt', () => {
  const old = tripsFromReceipts([{ k: '535|2026-12-08', d: '2026-12-08', late: 6 }], ['535|2026-12-08', '7063|2026-11-28', 'skräp']);
  assert.deepEqual(old.map((t) => [t.id, t.late]), [['tag|535|2026-12-08', 6], ['tag|7063|2026-11-28', null]]);
  const all = keepTrip(old, trip({ id: 'tag|535|2026-12-08', date: '2026-12-08', late: null, to: 'Malmö C' }));
  assert.equal(all.length, 2);
  assert.deepEqual([all[0].late, all[0].to], [6, 'Malmö C']);
  assert.deepEqual(validTrips([null, {}, 'x', { id: 'a', date: 'nej' }]), []);
});

test('planerad resa: räknas när den är framme, samma id som Mitt tåg', () => {
  const planned = {};
  assert.equal(tripFromPlan(planned, plan([ride()]), at('15:00')), null);
  const done = tripFromPlan(planned, plan([ride()]), at('18:10'));
  assert.deepEqual([done.id, done.to, done.late], ['tag|535|2026-12-08', 'Malmö C', null]);
  const live = ride({ to: P('Malmö Centralstation', '17:55', '18:20'), live: { arrived: true, departed: true } });
  assert.equal(tripFromPlan(planned, plan([live]), at('18:21')).late, 25);
});

test('en lokal resa sparar aldrig hållplatsen', () => {
  const bus = ride({ mode: 'bus', line: 'Buss 144', trainNumber: undefined, from: P('Fruängen', '13:25'), to: P('Hemvägen', '13:40') });
  const t = tripFromPlan({}, plan([bus]), at('18:10'));
  assert.equal(t.kind, 'transit');
  assert.ok(!JSON.stringify(t).includes('Hemvägen') && !JSON.stringify(t).includes('Fruängen'));
});

test('inställd biljett är inställd, en kortad resa räknas inte', () => {
  const planned = { anchor: { kind: 'train', number: '535', date: '2026-12-08', dep: '13:25' } };
  assert.equal(tripFromPlan(planned, plan([ride({ anchor: true, cancelled: true })]), at('12:00')).cancelled, true);
  assert.equal(tripFromPlan(planned, plan([ride({ anchor: true, live: { arrived: false, endsAt: 'Lund C' } })]), at('19:00'), true), null);
  assert.equal(tripFromPlan({}, plan([ride({ cancelled: true })]), at('19:00')), null);
});

test('fjolårets pass visas i januari', () => {
  assert.equal(defaultYear(['2027', '2026'], '2027-01-05'), '2026');
  assert.equal(defaultYear(['2027', '2026'], '2027-02-01'), '2027');
  assert.equal(defaultYear([], '2027-02-01'), '');
});

test('linjen börjar i första resans månad och håller sig inom 0–1', () => {
  const l = passLine(yearPass([trip({ id: 'a', date: '2026-11-28' }), trip({ id: 'b', date: '2026-12-31' })], '2026'));
  assert.deepEqual(l.months.map((m) => m.month), [10, 11]);
  assert.ok(l.ticks.every((x) => x > 0 && x < 1));
});

test('texterna', () => {
  const one = passText(yearPass([trip({ late: null })], '2026'));
  assert.deepEqual([one.title, one.big, one.unit, one.verdict, one.rows], ['Mitt 2026', '1', 'resa', 'Du kom fram.', []]);
  const late = yearPass([trip({ id: 'a', late: 150, to: 'Malmö C' }), trip({ id: 'b', late: 0 })], '2026');
  assert.equal(passText(late).verdict, '2 tim 30 min sent. Inte du.');
  assert.equal(passText(late, 'en').verdict, '2 h 30 min late. Not you.');
  assert.ok(passText(late).rows.some(([, v]) => v === 'Malmö C'));
  assert.ok(!JSON.stringify(passText(late, 'sv', { places: false }).rows).includes('Malmö'));
  assert.equal(passText(yearPass([trip({ late: 1 })], '2026')).verdict, 'Allt i tid. Du med.');
});
