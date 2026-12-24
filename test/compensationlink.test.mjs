// Rätt bolag för ersättningen: namnen som Trafikverket, ResRobot och Trafiklab skickar.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./support/tsx-loader.mjs', import.meta.url);
const { compensationLink, flightCompensationLink } = await import('../lib/compensation.ts');

test('bolagen får sin egen sida', () => {
  for (const [who, name] of [
    [['Västtrafik AB'], 'Västtrafik'],
    [['Västtrafik', 'Västtåg'], 'Västtrafik'],
    [['Öresundståg', 'Skånetrafiken'], 'Öresundståg'],
    [['Skånetrafiken', 'Pågatåg'], 'Skånetrafiken'],
    [['Vy Norrtåg'], 'Norrtåg'],
    [['Vy Tåg AB'], 'Vy'],
    [['VR'], 'VR'],
    [['Tåg i Bergslagen', 'SJ'], 'Tåg i Bergslagen'],
    [['X-trafik'], 'X-trafik'],
    [['Östgötatrafiken'], 'Östgötatrafiken'],
    [['SJ', 'SJ Snabbtåg'], 'SJ'],
    [['AB SL Kundtjänst'], 'SL'],
  ])
    assert.equal(compensationLink(...who).name, name, who.join(' + '));
});

test('okänt bolag och Vys bussar får översikten, aldrig en gissad länk', () => {
  for (const who of ['Kalmar länstrafik', 'Vy Bus4You', 'Vy flygbussarna', 'Everysport'])
    assert.deepEqual(compensationLink(who), { name: '', url: 'https://www.hallakonsument.se/varor-och-tjanster/resor/' });
});

test('flygbolag på IATA-kod eller flightnummer, annars Konsumentverket', () => {
  assert.equal(flightCompensationLink('SK1415').name, 'SAS');
  assert.equal(flightCompensationLink('D8').name, 'Norwegian');
  assert.match(flightCompensationLink('LH801').url, /konsumentverket\.se.*forsenat-flyg/);
  assert.match(flightCompensationLink('LH801', true).url, /installt-flyg/);
});
