// Motorn bakom "Åk senast" och "Gå": en regel för förseningar (juryn 29 nov 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { atLocal, clock, earlierNotice, leaveByMs, leaveStage, steadyNext } from '../lib/leaveBy.mjs';

const M = 60_000;
const T = atLocal('2026-11-29', '18:00');

test('klockslaget är målet minus restid och marginal', () => {
  assert.equal(clock(leaveByMs({ targetMs: atLocal('2026-11-29', '18:05'), travelMin: 18, marginMin: 5 })), '17:42');
  assert.equal(leaveByMs({ targetMs: NaN, travelMin: 18 }), null);
});

test('första tiden visas direkt', () => {
  assert.equal(steadyNext(null, T, T - 60 * M).shownMs, T);
});

test('skillnader under 3 minuter syns inte', () => {
  const s = steadyNext({ shownMs: T }, T - 2 * M, T - 60 * M);
  assert.equal(s.shownMs, T);
});

test('en tidigare tid visas direkt och sägs ut i 90 sekunder', () => {
  const now = T - 60 * M;
  const s = steadyNext({ shownMs: T }, T - 4 * M, now);
  assert.equal(s.shownMs, T - 4 * M);
  assert.equal(earlierNotice(s, now + 30_000), T);
  assert.equal(earlierNotice(s, now + 91_000), null);
});

test('en senare tid kräver två hämtningar i rad', () => {
  const now = T - 60 * M;
  const first = steadyNext({ shownMs: T }, T + 10 * M, now);
  assert.equal(first.shownMs, T);
  const second = steadyNext(first, T + 11 * M, now + M);
  assert.equal(second.shownMs, T + 11 * M);
});

test('en försening som krymper hinner aldrig flytta tiden', () => {
  const now = T - 60 * M;
  const first = steadyNext({ shownMs: T }, T + 12 * M, now);
  const second = steadyNext(first, T + 4 * M, now + M);
  assert.equal(second.shownMs, T);
});

test('de sista 20 minuterna flyttas tiden aldrig senare', () => {
  const now = T - 15 * M;
  const first = steadyNext({ shownMs: T }, T + 10 * M, now);
  const second = steadyNext(first, T + 10 * M, now + M);
  assert.equal(second.shownMs, T);
  // Men tidigare går fortfarande.
  assert.equal(steadyNext(second, T - 5 * M, now + 2 * M).shownMs, T - 5 * M);
});

test('läget före och efter klockslaget', () => {
  assert.equal(leaveStage(T, T - 30 * M), 'early');
  assert.equal(leaveStage(T, T - 5 * M), 'soon');
  assert.equal(leaveStage(T, T + 2 * M), 'now');
  assert.equal(leaveStage(T, T + 10 * M), 'late');
});
