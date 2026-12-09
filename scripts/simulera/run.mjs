// Störningsbänken: kör påhittade störningar genom de riktiga korten och skriver vad de säger.
// npm run simulera            (alla fall)
// npm run simulera -- kortad  (fall vars id innehåller "kortad")
import { build, stop } from 'esbuild';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { trainJourney } from '../../lib/trains.mjs';
import { ticketTrip } from '../../lib/ticket.mjs';
import { SCENARIOS, ROUTE, DATE } from './scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `simulera-${process.pid}.cjs`);
await build({
  entryPoints: [path.join(here, 'entry.tsx')],
  bundle: true,
  platform: 'node',
  // CommonJS: då kör Reacts act() med setImmediate och inte MessageChannel, så processen kan sluta.
  format: 'cjs',
  outfile: out,
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  logLevel: 'error',
  define: { 'process.env.NODE_ENV': '"development"' },
});
// esbuild håller annars en tjänst igång, så att testet aldrig blir klart.
await stop();

const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://alltiditid.se/' });
for (const k of ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Node', 'getComputedStyle', 'matchMedia']) {
  if (k === 'matchMedia') globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  else if (dom.window[k] !== undefined) Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true });
}
window.matchMedia = globalThis.matchMedia;
const LANG = process.env.SPRAK === 'en' ? 'en' : 'sv';
localStorage.setItem('alltiditid:sprak', LANG);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// Reacts act() köar med en MessageChannel per uppgift och stänger den aldrig. Öppna portar håller
// processen vid liv, så att testet aldrig blir klart. Här stängs porten när meddelandet kommit.
const RealChannel = globalThis.MessageChannel;
globalThis.MessageChannel = class extends RealChannel {
  constructor() {
    super();
    const { port1, port2 } = this;
    let handler = null;
    Object.defineProperty(port1, 'onmessage', {
      configurable: true,
      get: () => handler,
      set(fn) {
        handler = fn;
        port1.addEventListener('message', (e) => {
          port1.close();
          port2.close();
          fn(e);
        }, { once: true });
        port1.start();
      },
    });
  }
};
const realError = console.error;
console.error = (...a) => (String(a[0]).includes('act(') ? undefined : realError(...a));

// Klockan står still på scenariots tid.
const RealDate = Date;
let frozen = RealDate.now();
globalThis.Date = class extends RealDate {
  constructor(...a) {
    super(...(a.length ? a : [frozen]));
  }
  static now() {
    return frozen;
  }
};

const iso = (hhmm) => `${DATE}T${hhmm}:00.000+01:00`;
function announcements(state) {
  const anns = [];
  const names = ROUTE.map((r) => r[0]);
  for (const [name, arr, dep] of ROUTE) {
    const s = state[name] || {};
    const base = {
      AdvertisedTrainIdent: '535',
      LocationSignature: name,
      Advertised: true,
      ProductInformation: [{ Description: 'SJ Snabbtåg' }],
      InformationOwner: 'SJ',
      FromLocation: [{ LocationName: names[0], Order: 0 }],
      ToLocation: [{ LocationName: names[names.length - 1], Order: 0 }],
      ...(s.track ? { TrackAtLocation: s.track } : {}),
      ...(s.canceled ? { Canceled: true } : {}),
      ...(s.dev ? { Deviation: s.dev.map((d) => ({ Description: d })) } : {}),
      // TypeOfTraffic ("Buss" = ersättningsbuss) och OtherInformation ("Påstigning ej tillåten").
      ...(s.traffic ? { TypeOfTraffic: [{ Description: s.traffic }] } : {}),
      ...(s.other ? { OtherInformation: s.other.map((d) => ({ Description: d })) } : {}),
    };
    if (arr) anns.push({ ...base, ActivityType: 'Ankomst', AdvertisedTimeAtLocation: iso(arr), ...(s.arrEst ? { EstimatedTimeAtLocation: iso(s.arrEst) } : {}), ...(s.arrPlan ? { PlannedEstimatedTimeAtLocation: iso(s.arrPlan), PlannedEstimatedTimeAtLocationIsValid: true } : {}), ...(s.arrAct ? { TimeAtLocation: iso(s.arrAct) } : {}) });
    if (dep) anns.push({ ...base, ActivityType: 'Avgang', AdvertisedTimeAtLocation: iso(dep), ...(s.depEst ? { EstimatedTimeAtLocation: iso(s.depEst) } : {}), ...(s.depPlan ? { PlannedEstimatedTimeAtLocation: iso(s.depPlan), PlannedEstimatedTimeAtLocationIsValid: true } : {}), ...(s.depAct ? { TimeAtLocation: iso(s.depAct) } : {}) });
  }
  return anns;
}

function plannedFor(sc) {
  const toRow = ROUTE.find((r) => r[0] === sc.to);
  const anchor = { kind: 'train', number: '535', label: 'Tåg 535', date: DATE, dep: '13:25', from: 'Stockholm C', track: '12a', to: sc.to, arr: toRow[1], arrDate: DATE, margin: 0, onboard: !sc.before };
  const P = (name, time) => ({ name, time, rtTime: '', track: '', date: DATE });
  const onward = sc.onward
    ? { dep: sc.onward.dep, arr: sc.onward.arr, depDate: DATE, arrDate: DATE, minutes: 18, changes: 0, legs: [{ kind: 'ride', mode: 'bus', line: sc.onward.line, direction: sc.onward.direction, from: P(sc.onward.from, sc.onward.dep), to: P(sc.onward.to, sc.onward.arr), minutes: 18, cancelled: false }] }
    : null;
  const trip = ticketTrip(null, anchor, onward);
  return { to: sc.onward ? sc.onward.to : sc.to, from: 'Tåg 535', trip, savedAt: 0, anchor };
}

const { renderPlanned, renderMyTrain } = createRequire(import.meta.url)(out);

/** Kör fallen och returnerar vad korten sade, med brutna förväntningar. */
export async function simulate(filter = '', log = console.log) {
  const results = [];
  for (const sc of SCENARIOS.filter((s) => s.id.includes(filter))) {
  log(`\n━━ ${sc.id}: ${sc.title}`);
  log(`   Bör säga: ${sc.good}`);
  for (const [hhmm, state, expect = {}] of sc.at) {
    frozen = new RealDate(`${DATE}T${hhmm}:00`).getTime();
    const json = { number: '535', date: DATE, ...trainJourney(announcements(state), (s) => s, `${DATE}T${hhmm}`), updatedAt: '' };
    globalThis.fetch = async (url) => {
      // Egna svar (flyg): scenariot får adressen och läget.
      const own = sc.respond ? sc.respond(String(url), state) : undefined;
      if (own !== undefined) return own ? { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(own)) } : { ok: false, status: 502, json: async () => ({}) };
      if (sc.fail || !String(url).includes('action=train')) return { ok: false, status: 502, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(json)) };
    };
    const planned = await renderPlanned(sc.planned ? sc.planned({ ticketTrip, DATE }) : plannedFor(sc), frozen);
    localStorage.clear();
    localStorage.setItem('alltiditid:sprak', LANG);
    const mine = sc.noMyTrain ? '(inget tåg)' : await renderMyTrain('535', DATE, sc.to);
    const indent = (s) => s.split('\n').map((l) => `     ${l}`).join('\n');
    log(`\n   ${hhmm} · Min resa:\n${indent(planned)}`);
    log(`   ${hhmm} · Mitt tåg:\n${indent(mine)}`);
    const problems = [];
    for (const [card, text] of [['plan', `\n${planned}\n`], ['mine', `\n${mine}\n`]]) {
      for (const m of expect[card]?.must || []) if (!text.includes(m)) problems.push(`${card}: saknar "${m}"`);
      for (const m of expect[card]?.not || []) if (text.includes(m)) problems.push(`${card}: säger "${m.trim()}"`);
    }
    for (const p of problems) log(`   ✗ ${p}`);
    results.push({ id: sc.id, at: hhmm, planned, mine, problems });
  }
  }
  // jsdom-fönstrets timers släpper inte processen av sig själv.
  dom.window.close();
  return results;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const results = await simulate(process.argv[2] || '');
  const bad = results.filter((r) => r.problems.length);
  console.log(`\n${results.length - bad.length} av ${results.length} lägen säger rätt.`);
  process.exit(bad.length ? 1 : 0);
}
