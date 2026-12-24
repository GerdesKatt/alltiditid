/**
 * Reseplaneraren: ResRobot v2.1 (location.name och trip) till ett enkelt format.
 * Rena funktioner, så att de går att testa utan nätet.
 */

/** "PT1H25M" → 85 */
export function isoMinutes(text) {
  const m = /^P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(String(text || ''));
  if (!m) return 0;
  return Number(m[1] || 0) * 60 + Number(m[2] || 0);
}

const asArray = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const hhmm = (t) => (t ? String(t).slice(0, 5) : '');

/**
 * Första träffen för det man skrev: en hållplats (id) eller en adress/plats (koordinater).
 * ResRobot svarar med både StopLocation och CoordLocation i samma lista.
 */
export function pickDestination(data) {
  for (const item of asArray(data && data.stopLocationOrCoordLocation)) {
    const s = item.StopLocation;
    if (s && s.extId) return { kind: 'stop', id: String(s.extId), name: String(s.name || '') };
    const c = item.CoordLocation;
    if (c && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lon))) {
      return { kind: 'coord', lat: Number(c.lat), lon: Number(c.lon), name: String(c.name || '') };
    }
  }
  return null;
}

/**
 * Alla träffar i ett location.name-svar, som kandidater att jämföra med det man skrev.
 * Hållplatser får kind 'stop', adresser och platser 'address' (ResRobot skiljer dem inte åt).
 */
export function destinationCandidates(data) {
  const out = [];
  for (const item of asArray(data && data.stopLocationOrCoordLocation)) {
    const s = item.StopLocation;
    if (s && s.extId) {
      out.push({ kind: 'stop', id: String(s.extId), name: String(s.name || ''), detail: '', lat: Number(s.lat), lon: Number(s.lon) });
      continue;
    }
    const c = item.CoordLocation;
    if (c && Number.isFinite(Number(c.lat)) && Number.isFinite(Number(c.lon))) {
      out.push({ kind: 'address', name: String(c.name || ''), detail: '', lat: Number(c.lat), lon: Number(c.lon) });
    }
  }
  return out;
}

// ResRobots kategorikoder (catCode) till appens trafikslag.
const CAT_MODE = { 1: 'train', 2: 'train', 3: 'bus', 4: 'commuter', 5: 'subway', 6: 'tram', 7: 'bus', 8: 'ferry' };

function mode(product) {
  const code = Number(product && product.catCode);
  if (CAT_MODE[code]) return CAT_MODE[code];
  const out = String((product && product.catOutL) || '').toLowerCase();
  if (out.includes('flyg') && !out.includes('buss')) return 'flight';
  if (out.includes('tunnelbana')) return 'subway';
  if (out.includes('pendel')) return 'commuter';
  if (out.includes('spårv')) return 'tram';
  if (out.includes('båt') || out.includes('färja')) return 'ferry';
  if (out.includes('tåg')) return 'train';
  return 'bus';
}

/** Kortnamn på bolaget: "Storstockholms Lokaltrafik" → "SL". Okänt bolag skrivs som det är. */
const AGENCIES = [
  [/storstockholms lokaltrafik|^sl$/i, 'SL'],
  [/västtrafik/i, 'Västtrafik'],
  [/skånetrafiken/i, 'Skånetrafiken'],
  [/upplands lokaltrafik|^ul$/i, 'UL'],
  [/östgötatrafiken/i, 'Östgötatrafiken'],
  [/värmlandstrafik/i, 'Värmlandstrafik'],
  [/mälartåg|mälardalstrafik/i, 'Mälartåg'],
];
/** Bolaget: ResRobot v2.1 har det oftast i operatorInfo, ibland i operator (som tavlan läser). */
function operatorOf(p) {
  return String((p && (p.operator || (p.operatorInfo && (p.operatorInfo.name || p.operatorInfo.nameS)))) || '');
}

export function agencyName(operator) {
  const raw = String(operator || '').replace(/^(lt|blt)\s+/i, '').trim();
  for (const [re, name] of AGENCIES) if (re.test(raw)) return name;
  return raw;
}

/**
 * Trafikslag och nummer: "Buss 144", "Pendeltåg 43", "Regionaltåg 167", "Expressbuss 814".
 * ResRobots "Länstrafik - Buss" blir bara "Buss"; bolaget visas för sig (agency).
 */
function lineName(product, legMode) {
  const p = product || {};
  let kind = String(p.catOutL || p.catOutS || '')
    .replace(/^länstrafik\s*-?\s*/i, '')
    .replace(/^regional\s+tåg/i, 'Regionaltåg')
    // "Expressbuss Buss" → "Expressbuss", "Snabbtåg Tåg" → "Snabbtåg"
    .replace(/^(\S*?(tåg|buss|båt))\s+\2$/i, '$1')
    .trim();
  if (legMode === 'commuter' && /^tåg$/i.test(kind) && agencyName(operatorOf(p)) === 'SL') kind = 'Pendeltåg';
  // "Buss 814" i numret när slaget redan är Expressbuss: bara numret.
  const num = String(p.displayNumber || p.line || p.num || '')
    .replace(/^(buss|tåg|spårvagn|tunnelbana)\s+/i, '')
    .trim();
  if (kind && num) return `${kind[0].toUpperCase()}${kind.slice(1).toLowerCase()} ${num}`;
  return String(p.name || kind || num).replace(/^länstrafik\s*-\s*/i, '').trim();
}

function point(p, clean) {
  return {
    name: clean(String((p && p.name) || '')),
    time: hhmm(p && p.time),
    rtTime: hhmm(p && p.rtTime),
    date: String((p && p.date) || ''),
    // ResRobots realtidsdatum: buss 23:50 som går 00:20 har rtDate nästa dag.
    ...(p && p.rtDate && p.rtTime && p.rtDate !== p.date ? { rtDate: String(p.rtDate) } : {}),
    track: String((p && (p.rtTrack || p.track)) || ''),
    // Hållplatsens id, så att delen kan följas live (lib/rideLive.mjs).
    ...(p && p.extId ? { id: String(p.extId) } : {}),
  };
}

/** Minuter mellan två svenska klockslag med datum, eller null om något saknas. */
function clockSpan(d1, t1, d2, t2) {
  const a = Date.parse(`${d1}T${t1}:00Z`);
  const b = Date.parse(`${d2}T${t2}:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 60000);
}

/**
 * Ett byte där nästa del (levande tid) går innan förra delen (levande tid) kommer fram, plus
 * promenaden mellan dem (inte byten på samma plats, buggpanelen 21 dec 2026).
 * Tar resans alla delar; bara åk fungerar också (då räknas ingen promenad).
 */
export function missedTransfer(legs) {
  let prev = null;
  let walk = 0;
  for (const l of legs) {
    if (l.kind === 'walk') {
      if (prev && !l.transfer) walk += Number(l.minutes) || 0;
      continue;
    }
    if (l.kind !== 'ride') continue;
    const next = l;
    if (prev && !prev.cancelled && !next.cancelled) {
      const arr = Date.parse(`${(prev.to.rtTime && prev.to.rtDate) || prev.to.date}T${prev.to.rtTime || prev.to.time}:00Z`);
      const dep = Date.parse(`${(next.from.rtTime && next.from.rtDate) || next.from.date}T${next.from.rtTime || next.from.time}:00Z`);
      if (Number.isFinite(arr) && Number.isFinite(dep) && dep < arr + walk * 60_000) return true;
    }
    prev = next;
    walk = 0;
  }
  return false;
}

/**
 * Det ResRobot säger om en del utöver tiderna: ersättningstrafik/extratur (JourneyStatus)
 * och meddelanden (Notes) som beställningstrafik eller rullstolslyft.
 */
export function rideFlags(leg) {
  const out = {};
  const status = String((leg && leg.JourneyStatus) || '').toUpperCase();
  if (status === 'R' || status === 'REPLACEMENT') out.replacement = true;
  if (status === 'A' || status === 'ADDITIONAL') out.extra = true;
  const notes = asArray(leg && leg.Notes && leg.Notes.Note);
  const texts = [];
  for (const n of notes) {
    const text = String((n && n.value) || '').trim();
    if (!text) continue;
    // Meddelanden om trafiken (typ R/M/H) och beställning, inte attribut som "Wifi".
    const type = String(n.type || '').toUpperCase();
    if (/beställ|förbeställ|boka|anrop/i.test(text)) out.booking = true;
    if (type === 'R' || type === 'M' || type === 'H' || /beställ|förbeställ|boka|anrop|ersätt/i.test(text)) texts.push(text);
    if (String(n.key || '').toUpperCase() === 'AN' || /rullstolslyft/i.test(text)) out.wheelchairLift = true;
  }
  const uniq = [...new Set(texts)].slice(0, 2);
  if (uniq.length) out.notes = uniq.map((text) => ({ text, from: 'Trafikbolaget' }));
  return out;
}

/** ResRobots Trip-lista → [{ dep, arr, minutes, changes, legs }], högst `max`. */
export function mapTrips(data, { max = 4, clean = (n) => n } = {}) {
  const out = [];
  for (const trip of asArray(data && data.Trip)) {
    const legs = [];
    for (const leg of asArray(trip.LegList && trip.LegList.Leg)) {
      const from = point(leg.Origin, clean);
      const to = point(leg.Destination, clean);
      const walk = leg.type === 'WALK' || leg.type === 'TRSF';
      if (walk) {
        const minutes = isoMinutes(leg.duration);
        // Byten på samma ställe utan gång tar ingen plats i listan.
        if (minutes === 0 && from.name === to.name) continue;
        const meters = Number(leg.dist) || 0;
        // TRSF är ett byte: tiden är bytestiden med marginal (rulltrappor, spärrar), inte gångtid.
        if (leg.type === 'TRSF') {
          legs.push({ kind: 'walk', transfer: true, from, to, minutes, meters });
        } else {
          // ResRobot räknar ibland väntan in i gångsträckan ("Gå 15 min (112 m)"). Gångtiden
          // räknas då från sträckan (80 m i minuten) och resten blir väntan till nästa avgång.
          const walkMin = meters > 0 ? Math.max(1, Math.ceil(meters / 80)) : minutes;
          if (meters > 0 && minutes - walkMin >= 3) {
            legs.push({ kind: 'walk', from, to, minutes: walkMin, meters, wait: minutes - walkMin });
          } else {
            legs.push({ kind: 'walk', from, to, minutes, meters });
          }
        }
        continue;
      }
      const product = asArray(leg.Product)[0] || {};
      const legMode = mode(product);
      legs.push({
        kind: 'ride',
        mode: legMode,
        line: lineName(product, legMode),
        ...((legMode === 'train' || legMode === 'commuter') && /^\d{3,6}$/.test(String(product.num || '')) ? { trainNumber: String(product.num) } : {}),
        agency: agencyName(operatorOf(product)),
        direction: clean(String(leg.direction || '')),
        operator: String(product.operator || ''),
        from,
        to,
        minutes: isoMinutes(leg.duration),
        cancelled: leg.cancelled === true,
        ...rideFlags(leg),
      });
    }
    if (legs.length === 0) continue;
    // Väntan efter sista gångsträckan är ingen väntan till en avgång.
    const lastLeg = legs[legs.length - 1];
    if (lastLeg.kind === 'walk' && lastLeg.wait) delete lastLeg.wait;
    const rides = legs.filter((l) => l.kind === 'ride');
    const first = legs[0];
    const last = legs[legs.length - 1];
    const dep = first.from.rtTime || first.from.time;
    const arr = last.to.rtTime || last.to.time;
    const depDate = (first.from.rtTime && first.from.rtDate) || first.from.date;
    const arrDate = (last.to.rtTime && last.to.rtDate) || last.to.date;
    // Restiden ur de levande tiderna: en försening ändrar den (backendpanelen runda 2).
    const live = clockSpan(depDate, dep, arrDate, arr);
    const broken = trip.reachable === false || missedTransfer(legs);
    out.push({
      dep,
      arr,
      depDate,
      arrDate,
      minutes: live ?? isoMinutes(trip.duration),
      changes: Math.max(0, rides.length - 1),
      ...(broken ? { unreachable: true } : {}),
      legs,
    });
    if (out.length >= max) break;
  }
  return out;
}

/** Längre promenad än så här till första hållplatsen: titta också på bussen från närmaste. */
export const LONG_WALK_MINUTES = 10;

/** Första promenaden i en resa, om den är lång. */
export function longFirstWalk(trip, min = LONG_WALK_MINUTES) {
  const first = trip && trip.legs && trip.legs[0];
  return first && first.kind === 'walk' && !first.transfer && first.minutes >= min ? first : null;
}

/** "07:52" − 4 min → "07:48" (över midnatt räknas inte; resor från en position börjar sällan då). */
export function minusMinutes(time, minutes) {
  const [h, m] = String(time).split(':').map(Number);
  const total = (((h * 60 + m - minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Resor från närmaste hållplats, med promenaden dit först: så att de går att jämföra med resor
 * där man går hela vägen till en större hållplats.
 */
export function withStartWalk(trips, { from, stopName, meters, minutes }) {
  return trips
    .filter((tr) => tr.legs[0] && tr.legs[0].kind === 'ride')
    .map((tr) => {
      const ride = tr.legs[0];
      const start = ride.from.rtTime || ride.from.time;
      const leave = minusMinutes(start, minutes);
      // Promenaden börjar före midnatt när bussen går strax efter: dagen före.
      const rideDate = (ride.from.rtTime && ride.from.rtDate) || ride.from.date || tr.depDate;
      const walkDate = leave > start && rideDate ? new Date(Date.parse(`${rideDate}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10) : rideDate;
      const walk = {
        kind: 'walk',
        from: { ...from, time: leave, rtTime: '', date: walkDate },
        to: { name: stopName, time: ride.from.time, rtTime: ride.from.rtTime, track: '', date: ride.from.date || tr.depDate },
        minutes,
        meters,
      };
      return { ...tr, dep: leave, depDate: walkDate, minutes: tr.minutes + minutes, legs: [walk, ...tr.legs] };
    });
}

const arrivalKey = (tr) => `${tr.arrDate || tr.depDate} ${tr.arr}`;
const departKey = (tr) => `${tr.depDate} ${tr.dep}`;
const walkMinutesOf = (tr) => (tr.legs[0] && tr.legs[0].kind === 'walk' ? tr.legs[0].minutes : 0);
const signature = (tr) =>
  tr.legs
    .filter((l) => l.kind === 'ride')
    .map((l) => `${l.line}@${l.from.time}`)
    .join('|');

/**
 * Gå hela vägen eller ta bussen en bit: båda sorterade så att den som kommer fram först står
 * först, och vid samma ankomst den där man går hemifrån senast, sedan den med kortast promenad.
 */
export function mergeStarts(walkTrips, busTrips, max = 5) {
  const seen = new Set();
  const all = [];
  for (const tr of [...walkTrips, ...busTrips]) {
    const key = signature(tr);
    if (seen.has(key)) continue;
    seen.add(key);
    all.push(tr);
  }
  all.sort(
    (a, b) =>
      arrivalKey(a).localeCompare(arrivalKey(b)) ||
      departKey(b).localeCompare(departKey(a)) ||
      walkMinutesOf(a) - walkMinutesOf(b)
  );
  return all.slice(0, max);
}

/**
 * Ett annat sätt att börja samma resa: bussen från närmaste hållplats i stället för en lång
 * promenad (eller tvärtom), om den kommer fram lika tidigt. "Eller Buss 144 07:52".
 */
export function startAlternative(trip, trips) {
  if (!trip || !Array.isArray(trips)) return null;
  const mine = walkMinutesOf(trip);
  for (const other of trips) {
    if (other === trip || signature(other) === signature(trip)) continue;
    if (arrivalKey(other) > arrivalKey(trip)) continue;
    const ride = other.legs.find((l) => l.kind === 'ride');
    if (!ride) continue;
    const walk = walkMinutesOf(other);
    // Bara ett verkligt alternativ: minst fem minuter kortare promenad.
    if (mine - walk < 5) continue;
    return { line: ride.line, direction: ride.direction, from: ride.from.name, dep: ride.from.rtTime || ride.from.time, walk, mode: ride.mode };
  }
  return null;
}

/** ResRobot döper en koordinat till "59.310049, 18.022752". Det ska aldrig synas. */
export function isCoordName(name) {
  return /-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/.test(String(name || ''));
}

/**
 * Ger resans ändpunkter riktiga namn där ResRobot bara har koordinater: målet heter som
 * det man sökte ("Liljeholmen"), starten som den inskrivna platsen (eller tomt för positionen).
 */
export function nameEnds(trips, { from = '', to = '' } = {}) {
  const fix = (p, name) => (p && isCoordName(p.name) ? { ...p, name } : p);
  return trips.map((tr) => ({
    ...tr,
    legs: tr.legs.map((l) => ({ ...l, from: fix(l.from, from), to: fix(l.to, to) })),
  }));
}

const lastRideKey = (tr) => {
  const rides = tr.legs.filter((l) => l.kind === 'ride');
  const last = rides[rides.length - 1];
  return last ? `${last.line}@${last.from.date || tr.depDate} ${last.from.time}|${last.to.name}` : '';
};

/**
 * Resor som slutar med samma buss eller tåg kommer fram samtidigt: visa bara den där man
 * åker hemifrån senast (Nils 10 dec 2026: Lund C–Örkelljunga, tre tåg till samma buss 511 i
 * Hässleholm tog platserna, och tåget 30 min senare som Skånetrafiken visade kom aldrig med).
 * Vid samma avgång vinner färre byten. En resa som går att hinna vinner över en som inte gör det.
 */
export function latestOfSameRide(trips) {
  if (!Array.isArray(trips)) return [];
  // En resa med en inställd del går inte att ta (veckosvepet 14 dec: tåget 10:00 inställt
  // till samma buss tog platsen från tåget 09:30 som går).
  const blocked = (tr) => Boolean(tr.unreachable) || (tr.legs || []).some((l) => l.kind === 'ride' && l.cancelled);
  const better = (a, b) => {
    if (blocked(a) !== blocked(b)) return !blocked(a);
    const d = departKey(a).localeCompare(departKey(b));
    if (d !== 0) return d > 0;
    return a.changes < b.changes;
  };
  const best = new Map();
  for (const tr of trips) {
    const key = lastRideKey(tr);
    if (!key) continue;
    const cur = best.get(key);
    if (!cur || better(tr, cur)) best.set(key, tr);
  }
  return trips.filter((tr) => {
    const key = lastRideKey(tr);
    return !key || best.get(key) === tr;
  });
}

/**
 * Var "Fler resor" ska börja: en minut efter den sista resans första buss eller tåg (inte
 * promenaden dit, som kan börja tidigare). { date, time } eller null.
 */
export function laterFrom(trips) {
  let best = null;
  for (const tr of Array.isArray(trips) ? trips : []) {
    const ride = tr.legs && tr.legs.find((l) => l.kind === 'ride');
    if (!ride) continue;
    // ResRobots time= är när man går hemifrån: börjar resan med en promenad räknas från den,
    // annars hoppade nästa sida över bussen strax efter (veckosvepet 14 dec).
    const first = tr.legs[0];
    const walkFirst = first && first.kind === 'walk' && first.from && /^\d{2}:\d{2}/.test(String(first.from.time || ''));
    const date = (walkFirst && first.from.date) || ride.from.date || tr.depDate;
    const time = walkFirst ? first.from.time : ride.from.time;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !/^\d{2}:\d{2}/.test(String(time))) continue;
    const key = `${date} ${time.slice(0, 5)}`;
    if (!best || key > best) best = key;
  }
  if (!best) return null;
  const ms = Date.parse(`${best.replace(' ', 'T')}:00Z`) + 60_000;
  const d = new Date(ms).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
}

/** Rader till listan: de nya efter de gamla, utan dubbletter och utan tidigare resor till samma sista buss. */
export function appendTrips(old, more) {
  const seen = new Set();
  const all = [];
  for (const tr of [...(old || []), ...(more || [])]) {
    const key = `${tr.depDate} ${tr.dep}|${signature(tr)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    all.push(tr);
  }
  return latestOfSameRide(all);
}

/** Origin- och destinationsdelen ur en "Fler resor"-förfrågan, bara i de former servern själv skickar. */
export function safeEnd(part, kind) {
  const s = String(part || '');
  const id = new RegExp(`^${kind}Id=\\d{6,12}$`);
  const coord = new RegExp(`^${kind}CoordLat=-?\\d{1,2}(\\.\\d{1,15})?&${kind}CoordLong=-?\\d{1,3}(\\.\\d{1,15})?$`);
  return id.test(s) || coord.test(s) ? s : '';
}

/** Kortaste bytet vi räknar med, som Skånetrafiken (Nils 11 dec 2026: 9 min i Hässleholm). */
export const MIN_CHANGE_MINUTES = 9;
/** Väntar man så här länge vid ett byte är det värt att leta efter ett senare första tåg. */
export const LONG_WAIT_MINUTES = 15;

const legClock = (p, fallbackDate) => ({ date: (p.rtTime && p.rtDate) || p.date || fallbackDate, time: p.rtTime || p.time });
const clockMs = ({ date, time }) => Date.parse(`${date}T${time}:00Z`);
const msClock = (ms) => {
  const d = new Date(ms).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
};

/**
 * Första bytet där man väntar länge (ResRobot har ofta längre bytestid än trafikbolaget och
 * väljer då ett tidigare tåg). { rideIdx, nextIdx, stop, latest, wait } eller null: `latest` är
 * senast man behöver vara framme vid bytet för att hinna nästa del med MIN_CHANGE_MINUTES.
 */
export function longWait(trip, { minWait = LONG_WAIT_MINUTES, minChange = MIN_CHANGE_MINUTES } = {}) {
  if (!trip || !Array.isArray(trip.legs)) return null;
  const legs = trip.legs;
  for (let r = 0; r < legs.length; r++) {
    if (legs[r].kind !== 'ride') continue;
    let n = r + 1;
    let walk = 0;
    while (n < legs.length && legs[n].kind !== 'ride') {
      // Byten (TRSF) är ResRobots egen marginal, inte gång: räknas inte.
      if (!legs[n].transfer) walk += legs[n].minutes || 0;
      n++;
    }
    if (n >= legs.length) return null;
    const ride = legs[r];
    const next = legs[n];
    if (!ride.to.id || ride.cancelled || next.cancelled) continue;
    const arr = clockMs(legClock(ride.to, trip.depDate));
    const dep = clockMs(legClock(next.from, trip.depDate));
    if (!Number.isFinite(arr) || !Number.isFinite(dep)) continue;
    const wait = Math.round((dep - arr) / 60000) - walk;
    if (wait < minWait) continue;
    return { rideIdx: r, nextIdx: n, stop: { id: ride.to.id, name: ride.to.name }, latest: msClock(dep - (minChange + walk) * 60000), wait };
  }
  return null;
}

/**
 * Samma resa, men med ett senare första tåg till bytet: `prefix` är en resa från samma start
 * som är framme vid bytet senast `info.latest`. Null om prefix inte passar eller inte är senare.
 */
export function withLaterStart(trip, info, prefix) {
  if (!trip || !info || !prefix || !Array.isArray(prefix.legs) || prefix.legs.length === 0) return null;
  const last = prefix.legs[prefix.legs.length - 1];
  if (last.kind !== 'ride' || last.cancelled) return null;
  if (last.to.id !== info.stop.id && foldName(last.to.name) !== foldName(info.stop.name)) return null;
  const arrMs = clockMs(legClock(last.to, prefix.depDate));
  if (!(arrMs <= clockMs(info.latest))) return null;
  const firstRide = (tr) => tr.legs.find((l) => l.kind === 'ride');
  const oldFirst = firstRide(trip);
  const newFirst = firstRide(prefix);
  if (!oldFirst || !newFirst) return null;
  if (!(clockMs(legClock(newFirst.from, prefix.depDate)) > clockMs(legClock(oldFirst.from, trip.depDate)))) return null;
  const next = trip.legs[info.nextIdx];
  const depMs = clockMs(legClock(next.from, trip.depDate));
  const between = trip.legs.slice(info.rideIdx + 1, info.nextIdx).map((l) =>
    l.transfer ? { ...l, from: { ...l.from, ...legClock(last.to, prefix.depDate), rtTime: '' }, minutes: Math.round((depMs - arrMs) / 60000) } : l
  );
  const legs = [...prefix.legs, ...between, ...trip.legs.slice(info.nextIdx)];
  const rides = legs.filter((l) => l.kind === 'ride');
  const first = legs[0];
  const dep = first.from.rtTime || first.from.time;
  const depDate = (first.from.rtTime && first.from.rtDate) || first.from.date || prefix.depDate;
  const live = clockSpan(depDate, dep, trip.arrDate || trip.depDate, trip.arr);
  const out = { ...trip, dep, depDate, minutes: live ?? trip.minutes, changes: Math.max(0, rides.length - 1), legs, shortChange: true };
  if (missedTransfer(legs) || prefix.unreachable) out.unreachable = true;
  else delete out.unreachable;
  return out;
}

const foldName = (s) => String(s || '').toLowerCase().replace(/\s+(c|central|centralstation)$/, '').trim();
