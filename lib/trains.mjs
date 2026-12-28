// Tåg från Trafikverket (TrainAnnouncement): tåg som saknas på tavlan och ett
// tågs hela resa. Rena funktioner som går att testa utan nät (test/trains.test.mjs).
// Hämtningen finns i functions/api/trafik.js.
//
// Varför: Trafiklab skickar bara den närmaste timmen, och ett tåg vars prognos har
// passerat (t.ex. ett tåg som står still) räknas där som avgånget och kommer inte med.
// Trafikverket vet om tåget faktiskt har gått (TimeAtLocation).

import { announcementNotes } from './trainNotes.mjs';

const pad = (n) => String(n).padStart(2, '0');

/** Tid med tidszon från Trafikverket → svensk tid 'YYYY-MM-DDTHH:MM'. */
export function tvLocal(iso) {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Stockholm',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value])
  );
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}`;
}

function localMs(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(local || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
}

function minutesBetween(a, b) {
  const x = localMs(a);
  const y = localMs(b);
  return Number.isNaN(x) || Number.isNaN(y) ? null : Math.round((y - x) / 60000);
}

function descriptions(list) {
  return (Array.isArray(list) ? list : [list])
    .map((d) => (d && typeof d === 'object' ? d.Description : d))
    .map((d) => String(d || '').trim())
    .filter(Boolean);
}

/** Produktnamnet, t.ex. "SJ Snabbtåg" eller "Öresundståg". */
export function productName(ann) {
  return descriptions(ann.ProductInformation)[0] || 'Tåg';
}

function locationNames(list, nameOf) {
  return (Array.isArray(list) ? list : [])
    .slice()
    .sort((a, b) => (Number(a.Order) || 0) - (Number(b.Order) || 0))
    .map((l) => nameOf(String(l.LocationName || '').trim()))
    .filter(Boolean);
}

/** Pendeltåg täcks av Trafiklab och SL, och har egna nummerserier. De läggs inte till. */
function isCommuter(ann) {
  return /pendeltåg/i.test(productName(ann));
}

/**
 * Tåg från Trafikverket som saknas på tavlan. `known` är tågnumren som redan finns
 * (från Trafiklab). Tåg som har gått tas inte med; tåg som borde ha gått men inte
 * har det märks `pending`, så att appen inte gömmer dem som avgångna.
 */
export function missingTrains({ announcements, known, direction, nowLocal, nameOf, tvStation }) {
  const knownSet = new Set((known || []).map((k) => String(k || '').trim()).filter(Boolean));
  const now = localMs(nowLocal);
  const out = [];
  for (const ann of announcements || []) {
    const ident = String(ann.AdvertisedTrainIdent || '').trim();
    const scheduledLocal = tvLocal(ann.AdvertisedTimeAtLocation);
    if (!ident || !scheduledLocal || knownSet.has(ident) || isCommuter(ann)) continue;
    if (ann.Advertised === false || ann.Deleted === true) continue;
    // Har gått eller kommit för mer än två minuter sedan: inte med.
    const actual = tvLocal(ann.TimeAtLocation);
    if (actual && localMs(actual) < now - 2 * 60000) continue;
    const cancelled = Boolean(ann.Canceled);
    const notes = announcementNotes(ann);
    // Planerad ny tid (banarbete) räknas som prognos tills en riktig finns.
    const estimated = tvLocal(ann.EstimatedTimeAtLocation) || notes.planned;
    const expected = actual || estimated || scheduledLocal;
    if (cancelled && localMs(scheduledLocal) < now - 2 * 60000) continue;
    const offset = minutesBetween(scheduledLocal, expected) || 0;
    // Borde ha gått enligt prognosen men har inte gått: står kvar.
    const pending = !cancelled && !actual && localMs(expected) < now;

    const product = productName(ann);
    const ends = locationNames(direction === 'arrivals' ? ann.FromLocation : ann.ToLocation, nameOf);
    const deviation = [...notes.texts, ...descriptions(ann.Deviation)];
    if (pending && !estimated) deviation.unshift('Ny tid saknas');
    else if (pending) deviation.unshift(direction === 'arrivals' ? 'Inväntar ankomst' : 'Inväntar avgång');

    out.push({
      id: `tv-${ident}-${scheduledLocal}`,
      line: `${product} ${ident}`,
      trainNumber: ident,
      operator: String(ann.InformationOwner || ann.Operator || '').trim() || 'Trafikverket',
      destination: ends[ends.length - 1] || '',
      scheduledTime: scheduledLocal.slice(11, 16),
      newTime: '',
      estimatedTime: scheduledLocal.slice(11, 16),
      // Sen enligt Trafikverket: raden ska säga det (finalizeTiming sätter ny tid och tröskel).
      delayMinutes: !cancelled && offset > 0 ? offset : 0,
      status: cancelled ? 'cancelled' : offset > 0 ? 'delayed' : 'on-time',
      hasRealtime: true,
      track: ann.TrackAtLocation && !notes.bus ? String(ann.TrackAtLocation).trim() : '',
      deviation: deviation.join(' • '),
      ...(notes.bus ? { replacementBus: true } : {}),
      viaStops: [],
      directionType: direction,
      transportMode: 'train',
      ...(pending ? { pending: true } : {}),
      _trainCandidates: [ident],
      _scheduledLocal: scheduledLocal,
      _offsetMin: cancelled ? 0 : offset,
      _tvStation: tvStation,
    });
  }
  return out;
}

/**
 * En körning av tåget ur Trafikverkets annonseringar för `date` och dygnet efter. Samma nummer kan gälla
 * flera körningar: gårdagens slutbit efter midnatt (Öresundstågen byter datum i Malmö), eller en lös rad
 * från ett annat tåg. Ett långt uppehåll skiljer dem åt. Körningen som börjar `date` och har flest
 * stationer gäller. Tom lista när tåget inte går den dagen.
 */
export function pickRun(announcements, date) {
  const sorted = (announcements || [])
    .filter((a) => a && a.LocationSignature && a.Advertised !== false && a.Deleted !== true)
    .map((a) => ({ a, at: Date.parse(a.AdvertisedTimeAtLocation), end: a.ActivityType === 'Ankomst' }))
    .filter((r) => Number.isFinite(r.at))
    .sort((x, y) => x.at - y.at || Number(y.end) - Number(x.end));
  const runs = [];
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    const gap = prev ? (r.at - prev.at) / 60_000 : Infinity;
    const restarts = prev && prev.end && !r.end && prev.a.LocationSignature !== r.a.LocationSignature;
    // Från en avgång till nästa ankomst rullar tåget: ett nattåg kan göra det länge.
    const rolls = prev && !prev.end && r.end;
    // Nattågen till Narvik vänder på under åtta timmar: samma station ett dygn senare är nästa körning.
    const nextDay = prev && gap > 60 && runs[runs.length - 1].some((a) => a.LocationSignature === r.a.LocationSignature && a.ActivityType === r.a.ActivityType && r.at - Date.parse(a.AdvertisedTimeAtLocation) >= 20 * 3600_000);
    if (nextDay || gap > (restarts ? 60 : rolls ? 1080 : 480)) runs.push([]);
    runs[runs.length - 1].push(r.a);
  });
  // Tågets eget datum, när det finns: ett tåg från Danmark kan ha sin första svenska station efter midnatt.
  const startDay = (run) => String(run[0].ScheduledDepartureDateTime || '').slice(0, 10) || tvLocal(run[0].AdvertisedTimeAtLocation).slice(0, 10);
  const size = (run) => new Set(run.map((a) => a.LocationSignature)).size;
  return runs.filter((run) => startDay(run) === date).reduce((best, run) => (best.length && size(run) <= size(best) ? best : run), []);
}

/** Så långt mellan två rader för samma station att tåget har varit där två gånger. */
const REVISIT_MIN = 10;

/**
 * Ett tågs hela resa: en rad per station med ankomst och avgång. `announcements`
 * är tågets alla annonseringar (båda riktningarna) för en körning (pickRun). Ett tåg som går en slinga
 * (Pågatågen runt Malmö) är vid samma station två gånger och får två rader.
 */
export function trainJourney(announcements, nameOf, nowLocal) {
  const now = localMs(nowLocal);
  const byStation = new Map();
  const visits = [];
  let product = '';
  let owner = '';
  let from = '';
  let to = '';
  const inOrder = [...(announcements || [])].sort((a, b) => (Date.parse(a.AdvertisedTimeAtLocation) || 0) - (Date.parse(b.AdvertisedTimeAtLocation) || 0));
  for (const ann of inOrder) {
    if (ann.Advertised === false || ann.Deleted === true) continue;
    const sig = String(ann.LocationSignature || '').trim();
    if (!sig) continue;
    product = product || productName(ann);
    owner = owner || String(ann.InformationOwner || '').trim();
    if (!from) from = locationNames(ann.FromLocation, nameOf)[0] || '';
    if (!to) to = locationNames(ann.ToLocation, nameOf).slice(-1)[0] || '';
    const scheduled = tvLocal(ann.AdvertisedTimeAtLocation);
    let row = byStation.get(sig);
    // Avgången efter en ankomst hör till samma besök, hur länge tåget än står.
    const leaves = row && ann.ActivityType !== 'Ankomst' && row.arrival && !row.departure;
    if (!row || (!leaves && minutesBetween((row.departure || row.arrival)._at, scheduled) > REVISIT_MIN)) {
      row = { signature: sig, name: nameOf(sig) || sig };
      visits.push(row);
    }
    const notes = announcementNotes(ann);
    const estimated = tvLocal(ann.EstimatedTimeAtLocation) || notes.planned;
    const actual = tvLocal(ann.TimeAtLocation);
    const part = {
      scheduled: scheduled.slice(11, 16),
      // Dygnet för just denna station: nattåg passerar midnatt (buggpanelen 21 dec 2026).
      ...(scheduled.length >= 10 ? { date: scheduled.slice(0, 10) } : {}),
      ...(estimated && estimated !== scheduled ? { estimated: estimated.slice(11, 16) } : {}),
      ...(actual ? { actual: actual.slice(11, 16) } : {}),
      delay: minutesBetween(scheduled, actual || estimated || scheduled) || 0,
      _at: scheduled,
    };
    if (ann.ActivityType === 'Ankomst') row.arrival = part;
    else row.departure = part;
    if (ann.TrackAtLocation) row.track = String(ann.TrackAtLocation).trim();
    if (ann.Canceled) row.cancelled = true;
    // Buss i stället för tåg, och var man inte får kliva på eller av (lib/trainNotes.mjs).
    if (notes.bus) row.bus = notes.bus;
    if (notes.noBoarding) row.noBoarding = true;
    if (notes.noAlighting) row.noAlighting = true;
    const dev = [...notes.texts, ...descriptions(ann.Deviation)];
    if (dev.length) row.deviation = Array.from(new Set([...(row.deviation || []), ...dev]));
    byStation.set(sig, row);
  }
  const stops = visits.sort((a, b) =>
    String((a.departure || a.arrival)._at).localeCompare(String((b.departure || b.arrival)._at))
  );
  // Var tåget är nu: sista stationen med faktisk tid.
  let lastDone = -1;
  stops.forEach((s, i) => {
    if (s.departure?.actual || s.arrival?.actual) lastDone = i;
  });
  const last = stops[lastDone];
  let position = '';
  if (last) {
    const leftIt = Boolean(last.departure?.actual);
    const delay = (leftIt ? last.departure : last.arrival).delay;
    const late = delay > 0 ? ` · +${delay} min` : delay < 0 ? ` · ${-delay} min tidig` : ' · i tid';
    position = leftIt
      ? lastDone === stops.length - 1
        ? `Framme i ${last.name}${late}`
        : `Har lämnat ${last.name}${late}`
      : lastDone === stops.length - 1
      ? `Framme i ${last.name}${late}`
      : `Står i ${last.name}${late}`;
  } else if (stops.length && !Number.isNaN(now)) {
    position = `Har inte avgått från ${stops[0].name} än`;
  }
  for (const s of stops) {
    if (s.arrival) delete s.arrival._at;
    if (s.departure) delete s.departure._at;
    s.passed = stops.indexOf(s) <= lastDone;
  }
  return { product, operator: owner, from, to, position, stops };
}

/** Mål utan "C", "central" och skiljetecken, för att jämföra två källors namn. */
function destKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(c|central|centralstation|station)\b/g, '')
    .replace(/[^a-zåäö]/g, '');
}

/**
 * Tåg som byter nummer på vägen (t.ex. 10021 → 1021) fanns både som Trafiklab-rad och som
 * "saknad" Trafikverket-rad. Den saknade raden tas bort när ett tåg redan går samma minut
 * till samma mål (backendpanelen runda 2, punkt 13).
 */
export function dropRenumbered(extra, rows) {
  const taken = new Set(
    (Array.isArray(rows) ? rows : [])
      .filter((d) => d && (d.transportMode === 'train' || d.transportMode === 'commuter'))
      .map((d) => `${String(d._scheduledLocal || '').slice(0, 16)}|${destKey(d.destination)}`)
  );
  return (Array.isArray(extra) ? extra : []).filter((d) => !taken.has(`${String(d._scheduledLocal || '').slice(0, 16)}|${destKey(d.destination)}`));
}

/** "Tåg 171" säger inget om tåget, "SJ Regional 171" och "Mälartåg 928" gör det. */
function genericTrainLine(line) {
  return /^tåg\s+\S+$/i.test(String(line || '').trim());
}

/**
 * Samma tåg från två källor blir en rad. Stockholm C är fyra hållplatser hos Trafiklab,
 * och samma tåg kan komma från två av dem med olika bolagsnamn ("Mälartåg" och
 * "Mälardalstrafik AB", "SJ AB" och "SJ") och olika mål ("Uppsala central", "Uppsala C").
 * Utan det här stod 928 två gånger, om 5 och om 6 min (juryn, runda 3).
 *
 * Bara fjärr- och regionaltåg ('train'): de har ett unikt tågnummer per dag. Pendeltåg,
 * T-bana och bussar har linjenummer, och två turer kan gå samma minut.
 * Nyckel: tågnummer och ordinarie avgångstid (`_scheduledLocal`, 'YYYY-MM-DDTHH:MM').
 * Kvar blir raden med realtid, och om båda har det den senaste väntade tiden (säkrast
 * för den som ska hinna). Spår och avvikelse som bara den andra raden har tas med, och
 * ett tydligare linjenamn ("SJ Regional 171" i stället för "Tåg 171") med sitt bolag.
 */
export function mergeSameTrains(departures) {
  const list = Array.isArray(departures) ? departures : [];
  const keyOf = (d) => {
    if (!d) return '';
    const num = String(d.trainNumber || '').trim();
    // Öresundståg och Pågatåg är 'commuter' men har riktiga tågnummer (3–6 siffror); SL:s
    // pendeltåg har linjenummer (40, 43) och slås inte ihop (backendpanelen runda 2).
    if (d.transportMode !== 'train' && !(d.transportMode === 'commuter' && /^\d{3,6}$/.test(num))) return '';
    const at = String(d._scheduledLocal || '').slice(0, 16);
    return /^\d{1,6}$/.test(num) && at ? `${num}|${at}` : '';
  };
  const better = (a, b) => {
    if (Boolean(a.hasRealtime) !== Boolean(b.hasRealtime)) return a.hasRealtime ? a : b;
    if ((a.status === 'cancelled') !== (b.status === 'cancelled')) return a.status === 'cancelled' ? a : b;
    const ea = String(a.expectedAt || '');
    const eb = String(b.expectedAt || '');
    if (ea !== eb) return ea > eb ? a : b;
    return a;
  };
  const groups = new Map();
  for (const d of list) {
    const key = keyOf(d);
    if (!key) continue;
    const g = groups.get(key);
    if (g) g.push(d);
    else groups.set(key, [d]);
  }
  const merged = new Map();
  for (const [key, g] of groups) {
    if (g.length < 2) continue;
    let win = g.reduce((a, b) => better(a, b));
    const others = g.filter((d) => d !== win);
    const named = genericTrainLine(win.line) ? others.find((d) => !genericTrainLine(d.line)) : null;
    win = {
      ...win,
      ...(named ? { line: named.line, operator: named.operator || win.operator } : {}),
      track: win.track || others.find((d) => d.track)?.track || '',
      deviation: win.deviation || others.find((d) => d.deviation)?.deviation || '',
      _trainCandidates: Array.from(new Set(g.flatMap((d) => d._trainCandidates || []).filter(Boolean))),
    };
    merged.set(key, win);
  }
  if (merged.size === 0) return list;
  const out = [];
  const used = new Set();
  for (const d of list) {
    const key = keyOf(d);
    if (!merged.has(key)) {
      out.push(d);
      continue;
    }
    if (used.has(key)) continue;
    used.add(key);
    out.push(merged.get(key));
  }
  return out;
}
