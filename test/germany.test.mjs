import test from 'node:test';
import assert from 'node:assert/strict';
import { dbBoard, dbStationHits, dbTime, evaOf } from '../lib/germany.mjs';

test('id, tid och stationssökning', () => {
  assert.equal(evaOf('de:8002549'), '8002549');
  assert.equal(evaOf('de:x'), '');
  assert.equal(dbTime('2612011030'), '2026-12-01T10:30');
  const xml = '<stations><station name="Hamburg Hbf" eva="8002549" ds100="AH"/><station name="Hamburg-Harburg" eva="8000147"/><station name="Berlin Hbf" eva="8011160"/></stations>';
  assert.deepEqual(dbStationHits(xml, 'hamburg').map((h) => h.id), ['de:8002549', 'de:8000147']);
  assert.deepEqual(dbStationHits(xml, 'ham'), []);
});

test('tavlan: plan plus ändringar (ny tid, nytt spår, inställt)', () => {
  const plan = `<timetable station="Hamburg Hbf">
<s id="a1"><tl f="F" t="p" o="80" c="ICE" n="1075"/><dp pt="2612011000" pp="13" ppth="Hamburg Dammtor|Hannover Hbf|München Hbf"/></s>
<s id="a2"><tl c="RE" n="21211"/><dp pt="2612011010" pp="5" l="8" ppth="Lübeck Hbf"/></s>
<s id="a3"><tl c="EC" n="391"/><dp pt="2612011020" pp="7" ppth="Kobenhavn H"/></s>
<s id="a4"><tl c="ICE" n="9"/><ar pt="2612011030" pp="1" ppth="Berlin Hbf"/></s>
</timetable>`;
  const changes = '<timetable><s id="a1"><dp ct="2612011007" cp="14"/></s><s id="a3"><dp cs="c"/></s></timetable>';
  const rows = dbBoard([plan], changes, 'departures', '2026-12-01T09:55');
  assert.equal(rows.length, 3);
  assert.equal(rows[0].line, 'ICE 1075');
  assert.equal(rows[0].destination, 'München Hbf');
  assert.equal(rows[0].delayMinutes, 7);
  assert.equal(rows[0].track, 'Spår 14');
  assert.equal(rows[1].line, 'RE 8');
  assert.equal(rows[2].status, 'cancelled');
});
