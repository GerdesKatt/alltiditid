// Förseningsersättning: tågets hela sträcka avgör om 20- eller 60-minutersregeln gäller.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compensationShare, compensationThreshold, isLongRoute, routeKm, SHORT_ROUTE_KM } from '../lib/compensationRule.mjs';

const STHLM = { lat: 59.3301, lon: 18.0583 };
const SODERTALJE = { lat: 59.1955, lon: 17.6253 };
const UPPSALA = { lat: 59.8586, lon: 17.6454 };
const GOTEBORG = { lat: 57.7089, lon: 11.9746 };

test('routeKm summerar sträckan mellan stationerna', () => {
  const short = routeKm([UPPSALA, STHLM, SODERTALJE]);
  assert.ok(short > 80 && short < 110, `Uppsala–Södertälje ${short} km`);
  const long = routeKm([STHLM, GOTEBORG]);
  assert.ok(long > 380 && long < 420, `Stockholm–Göteborg ${long} km`);
});

test('routeKm utan läge på första eller sista stationen ger null', () => {
  assert.equal(routeKm([STHLM, { name: 'Okänd' }]), null);
  assert.equal(routeKm([STHLM]), null);
  assert.equal(routeKm(undefined), null);
});

test('sträckan avgör före produkten', () => {
  assert.equal(isLongRoute({ km: 400, product: 'Regionaltåg' }), true);
  assert.equal(isLongRoute({ km: 90, product: 'SJ Snabbtåg' }), false);
  assert.equal(isLongRoute({ km: SHORT_ROUTE_KM }), true);
  assert.equal(isLongRoute({ km: SHORT_ROUTE_KM - 1 }), false);
});

test('utan sträcka: snabbtåg och nattåg är långa, resten korta', () => {
  assert.equal(isLongRoute({ product: 'SJ Snabbtåg (574)' }), true);
  assert.equal(isLongRoute({ product: 'Nattåg' }), true);
  assert.equal(isLongRoute({ product: 'Snälltåget' }), true);
  assert.equal(isLongRoute({ product: 'Pendeltåg 43' }), false);
  assert.equal(isLongRoute({ product: 'Mälartåg' }), false);
  assert.equal(isLongRoute({}), false);
});

test('kort sträcka: 50, 75 och 100 % från 20, 40 och 60 min', () => {
  assert.equal(compensationThreshold(false), 20);
  assert.equal(compensationShare(19, false), 0);
  assert.equal(compensationShare(20, false), 50);
  assert.equal(compensationShare(39, false), 50);
  assert.equal(compensationShare(40, false), 75);
  assert.equal(compensationShare(60, false), 100);
});

test('lång sträcka: inget under 60 min, sedan 25 och 50 %', () => {
  assert.equal(compensationThreshold(true), 60);
  assert.equal(compensationShare(25, true), 0);
  assert.equal(compensationShare(59, true), 0);
  assert.equal(compensationShare(60, true), 25);
  assert.equal(compensationShare(119, true), 25);
  assert.equal(compensationShare(120, true), 50);
});

test('Öresundståg och Västtåg ger 20-minutersregeln också på långa sträckor', () => {
  assert.equal(isLongRoute({ km: 320, product: 'Öresundståg' }), false);
  assert.equal(isLongRoute({ km: 250, product: 'Regionaltåg', operator: 'Västtåg' }), false);
  assert.equal(isLongRoute({ km: 250, product: 'Regionaltåg', operator: 'Mälartåg' }), true);
});
