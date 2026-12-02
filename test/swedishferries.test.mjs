// Utlandsfärjorna från svenska hamnar: tidtabellen, avvikande dagar och förseningen från Digitraffic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SAILINGS, runsOn, searchSwedishPorts, shipOn, swedishFerryBoard, realtimeLocodes } from '../lib/swedishFerries.mjs';
import { normalizeCalls } from '../lib/seaFerries.mjs';

const toLocal = (iso) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .format(new Date(iso))
    .replace(' ', 'T');

test('Stadsgården en vanlig onsdagskväll: Helsingfors, Birka och Åbo i tidsordning', () => {
  const rows = swedishFerryBoard('STADSGARDEN', 'departures', Date.parse('2026-12-02T14:00:00Z'), toLocal);
  assert.deepEqual(
    rows.slice(0, 4).map((r) => [r.scheduledTime, r.destination, r.line]),
    [
      ['16:00', 'Helsingfors', 'Viking Line · M/S Gabriella BÅT'],
      ['17:30', 'Mariehamn', 'Birka · M/S Birka Gotland BÅT'],
      ['20:00', 'Åbo', 'Viking Line · M/S Viking Glory BÅT'],
      ['07:45', 'Åbo', 'Viking Line · M/S Viking Grace BÅT'],
    ]
  );
  assert.deepEqual(rows[0].viaStops, ['Mariehamn']);
  assert.equal(rows[0].deviation, '');
  assert.equal(rows[0].hasRealtime, false);
});

test('julafton: Gabriella 14:00, ingen Åbotrafik, Silja 15:30 och ingen Baltic Queen (jämnt datum)', () => {
  const sthlm = swedishFerryBoard('STADSGARDEN', 'departures', Date.parse('2026-12-24T06:00:00Z'), toLocal).filter((r) => r.expectedAt.startsWith('2026-12-24'));
  assert.deepEqual(sthlm.map((r) => [r.scheduledTime, r.destination]), [['14:00', 'Helsingfors'], ['17:30', 'Mariehamn']]);
  assert.equal(sthlm[0].deviation, 'Ändrad tid i dag');
  assert.equal(sthlm[0].line, 'Viking Line · M/S Gabriella BÅT');
  const varta = swedishFerryBoard('VARTAHAMNEN', 'departures', Date.parse('2026-12-24T06:00:00Z'), toLocal).filter((r) => r.expectedAt.startsWith('2026-12-24'));
  assert.deepEqual(varta.map((r) => [r.scheduledTime, r.destination]), [['15:30', 'Helsingfors']]);
});

test('Baltic Queen varannan dag, Finnlines efter veckodag, Eckerö dockad i januari', () => {
  const bq = SAILINGS.find((s) => s.route === 'ts-tll' && s.dir === 'dep');
  assert.equal(runsOn(bq, '2026-12-03'), true);
  assert.equal(runsOn(bq, '2026-12-04'), false);
  const monday = swedishFerryBoard('KAPELLSKAR', 'departures', Date.parse('2026-12-07T06:00:00Z'), toLocal).filter((r) => r.expectedAt.startsWith('2026-12-07'));
  assert.deepEqual(monday.map((r) => r.scheduledTime), ['10:30', '21:45']);
  assert.equal(swedishFerryBoard('GRISSLEHAMN', 'departures', Date.parse('2027-01-15T06:00:00Z'), toLocal).length, 0);
  const vlHel = SAILINGS.filter((s) => s.route === 'vl-hel' && s.dir === 'dep');
  assert.equal(vlHel.filter((s) => runsOn(s, '2027-01-08')).length, 0);
  assert.equal(shipOn(vlHel.find((s) => runsOn(s, '2027-01-09')), '2027-01-09'), 'Gabriella');
});

test('ankomst till Stadsgården blir sen när Gabriella lämnade Mariehamn sent', () => {
  const calls = normalizeCalls({
    portCalls: [
      {
        portCallId: 1, portToVisit: 'FIMHQ', prevPort: 'FIHEL', nextPort: 'SESTO', vesselName: 'GABRIELLA', vesselTypeCode: 20,
        // Tidtabell 04:30 åländsk tid = 02:30Z; lade ut 03:05Z = 35 min sent.
        portAreaDetails: [{ etd: '2026-12-03T02:30:00.000Z', atd: '2026-12-03T03:05:00.000Z' }],
      },
    ],
  });
  const rows = swedishFerryBoard('STADSGARDEN', 'arrivals', Date.parse('2026-12-03T05:00:00Z'), toLocal, calls);
  const hel = rows.find((r) => r.destination === 'Helsingfors');
  assert.equal(hel.scheduledTime, '10:10');
  assert.equal(hel.newTime, '10:45');
  assert.equal(hel.status, 'delayed');
  assert.equal(hel.hasRealtime, true);
  assert.match(hel.deviation, /Lämnade Mariehamn 35 min sent/);
  // Avgången samma dag får en varning.
  const dep = swedishFerryBoard('STADSGARDEN', 'departures', Date.parse('2026-12-03T05:00:00Z'), toLocal, calls).find((r) => r.destination === 'Helsingfors');
  assert.equal(dep.deviation.includes('väntas in'), false, 'fartyget hinner vända på fem timmar');
  assert.deepEqual(realtimeLocodes('STADSGARDEN').sort(), ['FIMHQ', 'FITKU']);
});

test('sökningen hittar hamnarna på rederi och namn', () => {
  assert.equal(searchSwedishPorts('viking line')[0].id, 'sf:STADSGARDEN');
  assert.equal(searchSwedishPorts('Värtahamnen')[0].name, 'Värtahamnen färjeterminal');
  assert.equal(searchSwedishPorts('silja')[0].id, 'sf:VARTAHAMNEN');
  assert.equal(searchSwedishPorts('grisslehamn')[0].id, 'sf:GRISSLEHAMN');
  assert.equal(searchSwedishPorts('finnlines')[0].id, 'sf:KAPELLSKAR');
  assert.deepEqual(searchSwedishPorts('xy'), []);
});

test('bevakningen sparar bara rader med tider och datum', async () => {
  const { timetableLines, lineDiff } = await import('../scripts/ferry-watch.mjs');
  const html = '<script>var x="10.00"</script><h2>Tidtabell</h2><p>Avgång dagligen</p><tr><td>16.00</td><td>22.55/23.00</td></tr><p>Jultrafik 24/12 2026</p><p>Boka nu!</p><footer>© 2026 Viking Line</footer>';
  const lines = timetableLines(html);
  assert.deepEqual(lines, ['16.00 22.55/23.00', 'Jultrafik 24/12 2026']);
  assert.deepEqual(lineDiff(lines, ['16.30 23.20/23.25', 'Jultrafik 24/12 2026']), { added: ['16.30 23.20/23.25'], removed: ['16.00 22.55/23.00'] });
});
