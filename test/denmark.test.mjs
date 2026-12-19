import test from 'node:test';
import assert from 'node:assert/strict';
import {
  baseStopName,
  danishBoard,
  danishHits,
  danishStopId,
  daysHex,
  foreignStop,
  queryKey,
  runsOn,
  searchKeys,
  shardOf,
  swedishName,
} from '../lib/denmark.mjs';
import { build } from '../scripts/build-denmark.mjs';

const csv = (rows) => () => Buffer.from(rows.join('\n'));

// En liten GTFS: ett IC-tåg Odense → København H och en nattbuss som går efter midnatt.
const gtfs = {
  'agency.txt': csv(['agency_id,agency_name', '203,DSB', '221,Movia']),
  'calendar.txt': csv([
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    '1,1,1,1,1,1,0,0,20261214,20270310',
    '2,0,0,0,0,0,1,1,20261214,20270310',
  ]),
  'calendar_dates.txt': csv(['service_id,date,exception_type', '1,20261224,2', '2,20261224,1']),
  'routes.txt': csv(['route_id,agency_id,route_short_name,route_long_name,route_type', 'IC,203,IC,,2', 'N,221,5N,,3']),
  'stops.txt': csv([
    'stop_id,stop_name,stop_lat,stop_lon,location_type',
    '000008600512,"Odense St.",55.4016,10.3870,0',
    '000008600626,"København H",55.6726,12.5646,0',
    '000008603330,"København H (Metro)",55.6722,12.5652,0',
    '000007400003,"Malmö C",55.6094,13.0008,0',
    '000000000001,"Rådhuspladsen",55.6759,12.5690,0',
  ]),
  'trips.txt': csv([
    'route_id,service_id,trip_id,trip_headsign,trip_short_name',
    'IC,1,t1,"København H",000180',
    'N,2,t2,"Rådhuspladsen",',
    'IC,1,t3,"Malmö C",001080',
  ]),
  'stop_times.txt': csv([
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type,stop_headsign',
    't1,8:00:00,8:00:00,000008600512,1,0,0,',
    't1,9:30:00,9:30:00,000008600626,2,0,0,',
    't2,24:10:00,24:10:00,000008603330,1,0,0,',
    't2,24:20:00,24:20:00,000000000001,2,0,0,',
    't3,10:00:00,10:02:00,000008600626,1,0,0,',
    't3,10:40:00,10:40:00,000007400003,2,0,0,',
  ]),
};

test('id, utländska stationer och namn', () => {
  assert.equal(danishStopId('dk:000008600626'), '000008600626');
  assert.equal(danishStopId('dk:../x'), '');
  assert.equal(foreignStop('000007400003'), true);
  assert.equal(foreignStop('000008020400'), true);
  assert.equal(foreignStop('000008600626'), false);
  assert.equal(foreignStop('000000000920'), false);
  assert.equal(foreignStop('000461011300'), false);
  assert.equal(baseStopName('København H (Metro)'), 'København H');
  assert.equal(baseStopName('Dyrupgårds Alle (Odense Kommune)'), 'Dyrupgårds Alle (Odense Kommune)');
  assert.equal(swedishName('København H'), 'Köpenhamn H');
  assert.equal(swedishName('Hedelandsvej (Københavnsvej)'), '');
  assert.equal(shardOf('000008600626'), shardOf('000008600626'));
  assert.match(shardOf('x'), /^\d{3}$/);
});

test('dagar som hex', () => {
  const hex = daysHex([0, 5, 9], 12);
  assert.equal(runsOn(hex, 0), true);
  assert.equal(runsOn(hex, 1), false);
  assert.equal(runsOn(hex, 5), true);
  assert.equal(runsOn(hex, 9), true);
  assert.equal(runsOn(hex, 40), false);
  assert.equal(runsOn(hex, -1), false);
});

test('sökning: svenska namn, hela ord före början av ord, "St." styr inte', () => {
  assert.equal(queryKey('St. Nørreport'), 'no');
  assert.ok(searchKeys('Nørreport St.').includes('no'));
  assert.ok(!searchKeys('Nørreport St.').includes('st'));
  const list = [
    ['1', 'Rønnebærvej (Godthåbsvej)', '', 16, 900],
    ['2', 'Rønne Havn', '', 32, 50],
    ['3', 'København H', 'Köpenhamn H', 1 | 2 | 4 | 16, 5000],
  ];
  assert.equal(danishHits(list, 'Rønne')[0].id, 'dk:2');
  const kh = danishHits(list, 'Köpenhamn')[0];
  assert.equal(kh.id, 'dk:3');
  assert.equal(kh.name, 'Köpenhamn H (København H)');
  assert.equal(kh.place, 'Danmark');
  assert.deepEqual(kh.modes, ['Tåg', 'S-tog', 'Metro', 'Buss']);
  assert.equal(danishHits(list, 'kø').length, 0);
});

test('bygget: platser slås ihop, utlandet hoppas över, tåget får nummer', () => {
  const r = build(gtfs, '2026-12-21');
  assert.equal(r.start, '2026-12-20');
  const all = Object.assign({}, ...[...r.shards.values()].map((s) => s.p));
  assert.ok(all['000008600626'], 'København H');
  assert.ok(!all['000008603330'], 'Metro-hållplatsen ingår i København H');
  assert.ok(!all['000007400003'], 'Malmö C finns redan i appen');
  const sh = r.shards.get(shardOf('000008600626'));
  // Måndag 21 dec kl. 09:00: tåget från Odense kommer 09:30, tåget mot Malmö går 10:02.
  const dep = danishBoard(sh, '000008600626', 'departures', '2026-12-21T09:00');
  assert.equal(dep.departures.length, 1);
  assert.equal(dep.departures[0].line, 'Tåg IC');
  assert.equal(dep.departures[0].trainNumber, '1080');
  assert.equal(dep.departures[0].destination, 'Malmö C');
  assert.equal(dep.departures[0].scheduledTime, '10:02');
  assert.equal(dep.departures[0].hasRealtime, false);
  const arr = danishBoard(sh, '000008600626', 'arrivals', '2026-12-21T09:00');
  assert.equal(arr.departures[0].destination, 'Odense St.');
  assert.equal(arr.departures[0].scheduledTime, '09:30');
  assert.equal(arr.departures.length, 1, 'tåget mot Malmö börjar här och är ingen ankomst');
  // Julafton (torsdag) går inga vardagståg, men helgbussen går (calendar_dates).
  const xmas = danishBoard(sh, '000008600626', 'departures', '2026-12-24T09:00');
  assert.equal(xmas.departures.filter((d) => d.line === 'Tåg IC').length, 0);
});

test('nattbussen efter midnatt räknas till rätt dag', () => {
  const r = build(gtfs, '2026-12-21');
  const sh = r.shards.get(shardOf('000008600626'));
  // Lördagens tur 24:10 går söndag 27 dec kl. 00:10.
  const night = danishBoard(sh, '000008600626', 'departures', '2026-12-27T00:00');
  assert.equal(night.departures.length, 1);
  assert.equal(night.departures[0].line, 'Buss 5N');
  assert.equal(night.departures[0].expectedAt, '2026-12-27T00:10');
  assert.equal(night.departures[0].destination, 'Rådhuspladsen');
  // Fredag kväll finns den inte (helgtrafik).
  assert.equal(danishBoard(sh, '000008600626', 'departures', '2026-12-26T00:00').departures.length, 0);
  // Utanför filens dagar.
  assert.equal(danishBoard(sh, '000008600626', 'departures', '2027-06-01T09:00').outOfRange, true);
});
