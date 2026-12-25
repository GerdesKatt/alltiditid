// Små flygplatser utan öppen tavla (Jonairs linjer): tavlan byggs av navets tavla åt andra hållet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/trafik.js';
import { airportByIata, airportForQuery, otherAirports } from '../lib/flights.mjs';
import { hubBoard } from '../lib/hubFlights.mjs';

const ARN = airportByIata('ARN');
const LLA = airportByIata('LLA');
const NOW = '2027-01-10T20:00';
// Så ser flygen ut i appens svar från Arlanda (kontrollerat mot livedata för 28 dec 2026): ingen
// placeIata, Torsby utan via, Mora bara som via på väg till Sveg.
const f = (flightId, place, time, extra = {}) => {
  const scheduledAt = `2027-01-11T${time}`;
  return { id: `${flightId}|${scheduledAt}`, flightId, airline: 'Jonair', airlineIata: 'JON', place, scheduledAt, scheduledTime: time, expectedAt: scheduledAt, status: 'on-time', terminal: '2', domestic: true, ...extra };
};
const mora = { via: ['Mora'], viaIata: ['MXX'] };
const arnArrivals = [f('JON051', 'Torsby', '07:30'), f('JON031', 'Sveg', '08:15', mora), f('JON035', 'Sveg', '13:50'), f('SK100', 'Malmö', '07:30', { airlineIata: 'SK' })];
const board = (iata, direction, flights, now = NOW, hub = ARN) => hubBoard(airportByIata(iata), hub, direction, flights, now);

test('Torsby: avgången ur tidtabellen när Arlandas tid stämmer med den', () => {
  const [a, ...rest] = board('TYF', 'departures', arnArrivals);
  assert.equal(rest.length, 0);
  assert.equal(a.scheduledTime, '06:05');
  assert.equal(a.planned, 'timetable');
  assert.equal(a.place, 'Arlanda');
  assert.deepEqual(a.via, ['Hagfors']);
  assert.equal(a.hub.scheduledTime, '07:30');
  assert.equal(a.terminal, undefined);
});

test('Hagfors: samma flyg som Torsby, men ingen påhittad tid', () => {
  const [a, ...rest] = board('HFS', 'departures', arnArrivals);
  assert.equal(rest.length, 0);
  assert.equal(a.planned, 'hub');
  assert.equal(a.hub.time, '07:30');
  assert.equal(a.via, undefined);
});

test('Mora och Sveg delar flyg: Mora via, Sveg sist', () => {
  assert.deepEqual(board('MXX', 'departures', arnArrivals).map((x) => [x.flightId, x.scheduledTime, x.via]), [['JON031', '07:30', undefined]]);
  assert.deepEqual(board('EVG', 'departures', arnArrivals).map((x) => [x.flightId, x.planned, x.via]), [['JON031', 'hub', ['Mora']], ['JON035', 'hub', undefined]]);
});

test('Pajala: ändrad tid på Luleå ger beräknad tid, och fredagens egen rad används', () => {
  const list = board('PJA', 'arrivals', [f('JON012', 'Pajala', '06:35'), f('JON014', 'Pajala', '18:25')], NOW, LLA);
  assert.deepEqual(list.map((x) => [x.scheduledTime, x.planned]), [['07:10', 'estimated'], ['19:00', 'timetable']]);
  const [fri] = board('PJA', 'arrivals', [f('JON012', 'Pajala', '10:10')], NOW, LLA);
  assert.deepEqual([fri.scheduledTime, fri.planned], ['10:45', 'timetable']);
});

test('försening och inställt kommer från navet', () => {
  const late = f('JON052', 'Torsby', '09:15', { status: 'delayed', delayMinutes: 25, expectedAt: '2027-01-11T09:40', gate: 'F1' });
  const [a] = board('TYF', 'arrivals', [late]);
  assert.equal(a.scheduledTime, '10:40');
  assert.equal(a.status, 'on-time');
  assert.deepEqual([a.hub.time, a.hub.delayMinutes, a.hub.gate], ['09:40', 25, 'F1']);
  assert.equal(board('TYF', 'departures', [f('JON051', 'Torsby', '07:30', { status: 'cancelled' })])[0].status, 'cancelled');
});

test('raden ligger kvar tills planet är framme, förseningen inräknad', () => {
  const flown = [f('JON052', 'Torsby', '09:15', { status: 'delayed', delayMinutes: 25, expectedAt: '2027-01-11T09:40', done: true })];
  assert.equal(board('TYF', 'arrivals', flown, '2027-01-11T11:15').length, 1);
  assert.equal(board('TYF', 'arrivals', flown, '2027-01-11T11:25').length, 0);
  assert.equal(board('TYF', 'arrivals', flown, '2027-01-11T10:00')[0].done, undefined);
  assert.equal(board('TYF', 'departures', [arnArrivals[0]], '2027-01-11T06:25').length, 0);
});

test('sökningen hittar dem med ortens namn', () => {
  assert.equal(airportForQuery('Torsby').iata, 'TYF');
  assert.equal(airportForQuery('mora flygplats').iata, 'MXX');
  assert.equal(airportForQuery('Härjedalen Airport').iata, 'EVG');
  assert.equal(airportForQuery('mor'), null);
  assert.deepEqual(otherAirports('hagfors').map((a) => a.iata), ['HFS']);
});

test('API: Torsbys tavla frågar bara Arlanda, och fel från Swedavia blir ett fel', async () => {
  const realFetch = globalThis.fetch;
  const asked = [];
  const soon = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 19) + 'Z';
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return new Response(JSON.stringify({ Flights: asked.length > 1 ? [] : [{ FlightId: 'JON051', DepartureAirportSwedish: 'Torsby', AirlineOperator: { IATA: 'JON', Name: 'Jonair' }, ArrivalTime: { ScheduledUtc: soon }, LocationAndStatus: { Terminal: '2', FlightLegStatus: 'DEL' } }] }));
  };
  const call = (env) => onRequest({ request: new Request('https://alltiditid.se/api/trafik?action=flights&airport=TYF&direction=departures'), env, waitUntil() {} });
  try {
    const j = await (await call({ SWEDAVIA_FLIGHTINFO_KEY: 'x' })).json();
    assert.equal(j.airport, 'TYF');
    assert.equal(j.source, 'hub');
    assert.deepEqual(j.flights.map((x) => [x.flightId, x.status]), [['JON051', 'cancelled']]);
    assert.ok(asked.length && asked.every((u) => u.includes('/ARN/arrivals/')));
    assert.equal((await call({})).status, 503);
  } finally {
    globalThis.fetch = realFetch;
  }
});
