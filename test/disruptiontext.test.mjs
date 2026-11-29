// Störningstexter: ett språk i taget, och bara texter som säger något (UX-revisionen, fynd 6 och 10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saysSomething, textInLanguage } from '../lib/disruptionText.mjs';

const both = 'Tåg mot Hagsätra avgår från Gullmarsplan. Trains bound for Hagsätra depart from Gullmarsplan.';

test('svenska och engelska i samma text delas', () => {
  assert.equal(textInLanguage(both, 'sv'), 'Tåg mot Hagsätra avgår från Gullmarsplan.');
  assert.equal(textInLanguage(both, 'en'), 'Trains bound for Hagsätra depart from Gullmarsplan.');
  const sv = 'Gamla stan: Hissen till och från plattformen mot Gullmarsplan och Liljeholmen är avstängd. Läs mer på sl.se.';
  assert.equal(textInLanguage(sv, 'sv'), sv);
  assert.equal(textInLanguage(sv, 'en'), sv);
});

test('en rubrik utan händelse är ingen störning', () => {
  for (const x of ['Buss', 'Åkareplatsen', 'NE Terminalen', 'Buss 22K']) assert.equal(saysSomething(x), false, x);
  for (const x of ['Inställda avgångar', 'Hissen är avstängd', 'Förseningar och inställda avgångar']) assert.equal(saysSomething(x), true, x);
});

import { genitive, inSenderName } from '../lib/disruptionText.mjs';

test('trafikbolagets "vår" blir bolagets namn', () => {
  assert.equal(
    inSenderName('Om du känner dig otrygg eller ser någon som behöver hjälp, chatta med vår trygghetscentral i SL-appen eller ring 020-120 25 25.', 'SL'),
    'Om du känner dig otrygg eller ser någon som behöver hjälp, chatta med SL:s trygghetscentral i SL-appen eller ring 020-120 25 25.'
  );
  assert.equal(inSenderName('Vi ber om ursäkt för besväret. Kontakta oss på sl.se.', 'SL'), 'SL ber om ursäkt för besväret. Kontakta SL på sl.se.');
  assert.equal(inSenderName('Våra bussar går inte.', 'Västtrafik'), 'Västtrafiks bussar går inte.');
  assert.equal(inSenderName('We apologise for the inconvenience. Contact us. We are working on it.', 'SL'), 'SL apologises for the inconvenience. Contact SL. SL is working on it.');
});

test('bara hela ord, och bara med en känd avsändare', () => {
  assert.equal(inSenderName('Vårby gård, Viby, Ovi och Vinsta', 'SL'), 'Vårby gård, Viby, Ovi och Vinsta');
  assert.equal(inSenderName('Vi ber om ursäkt.', ''), 'Vi ber om ursäkt.');
  assert.equal(inSenderName('Vi ber om ursäkt.', 'SL, Trafikverket'), 'Vi ber om ursäkt.');
  assert.deepEqual(['SL', 'UL', 'Västtrafik', 'Skånetrafiken', 'Trafikverket'].map(genitive), ['SL:s', 'UL:s', 'Västtrafiks', 'Skånetrafikens', 'Trafikverkets']);
});
