/**
 * Årspasset (Nils 24 dec 2026): årets resor i några få siffror, att dela som bild.
 * Rena funktioner; resorna sparas i webbläsaren av lib/passStore.ts. Testas i test/yearpass.test.mjs.
 *
 * En resa: { id, date, kind, what, from, to, late, cancelled }. `late` är minuter sent fram (flyg utan
 * ankomsttavla: minuter sent iväg), eller null när ingen livetid fanns. Null gissas aldrig till "i tid".
 */
import { lateMinutes } from './ticket.mjs';
import { nextStep } from './tripStep.mjs';

/** Högst så här sent räknas som i tid, samma gräns som veckans kvitto (lib/week.mjs). */
export const ON_TIME_MAX = 2;

/** Samma id för ett tåg eller flyg vare sig det sparats som Mitt tåg, Mitt flyg eller biljett. */
export const trainTripId = (number, date) => `tag|${number}|${date}`;
export const flightTripId = (flightId, scheduledAt) => `flyg|${flightId}|${scheduledAt}`;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const short = (name) => String(name || '').replace(/\s+\(?T-bana\)?$/i, '').replace(/\bCentralstation\b/, 'C').trim();

export function validTrips(list) {
  return (Array.isArray(list) ? list : []).filter((t) => t && typeof t.id === 'string' && DATE.test(String(t.date)));
}

/** Lägger till resan, eller fyller på den som redan finns. En känd försening skrivs aldrig över av en okänd. */
export function keepTrip(list, trip) {
  const i = list.findIndex((t) => t.id === trip.id);
  if (i < 0) return [...list, trip];
  const old = list[i];
  const next = [...list];
  next[i] = {
    ...old,
    what: trip.what || old.what,
    from: trip.from || old.from,
    to: trip.to || old.to,
    late: trip.late ?? old.late,
    cancelled: trip.cancelled,
  };
  return next;
}

/** Kvittona från före årspasset: `notes` har datum och försening, `keys` bara "535|2026-11-28". */
export function tripsFromReceipts(notes, keys) {
  const out = new Map();
  const add = (key, date, late) => {
    const [number, day] = String(key).split('|');
    if (!number || !DATE.test(String(date || day))) return;
    const id = trainTripId(number, day || date);
    if (!out.has(id)) out.set(id, { id, date: date || day, kind: 'train', what: number, from: '', to: '', late, cancelled: false });
  };
  for (const n of Array.isArray(notes) ? notes : []) if (n) add(n.k, n.d, Number.isFinite(n.late) ? n.late : null);
  for (const k of Array.isArray(keys) ? keys : []) add(k, '', null);
  return [...out.values()];
}

/**
 * En planerad resa som årspassets resa, eller null när den inte är framme (eller inte gick att följa klart).
 * `over`: resan är passerad och kortet borta, så att tiden avgör i stället för läget.
 */
export function tripFromPlan(planned, trip, now, over = false) {
  const rides = ((trip && trip.legs) || []).filter((l) => l.kind === 'ride');
  const last = rides[rides.length - 1];
  if (!last || !DATE.test(String(trip.depDate))) return null;
  const anchor = planned.anchor && !planned.anchor.manual ? planned.anchor : null;
  const booked = anchor ? rides.find((r) => r.anchor) : null;
  // Den långa delen ger resmålet. Lokala hållplatser sparas inte: de kan peka ut var man bor.
  const long = booked || [...rides].reverse().find((r) => r.mode === 'train' || r.mode === 'flight') || null;
  const number = !anchor && long && long.mode === 'train' ? String(long.trainNumber || '').split(',')[0].trim() : '';
  const id = anchor
    ? anchor.kind === 'train'
      ? trainTripId(anchor.number, anchor.trainDate || anchor.date)
      : flightTripId(anchor.number, anchor.scheduledAt || `${anchor.date}T${anchor.dep}`)
    : number
      ? trainTripId(number, long.from.date || trip.depDate)
      : `resa|${trip.depDate}|${trip.dep}|${last.line}`;
  const base = {
    id,
    date: trip.depDate,
    kind: long ? (long.mode === 'flight' ? 'flight' : 'train') : 'transit',
    what: last === booked ? anchor.number : number && last === long ? number : last.line || '',
    from: long ? short(long.from.name) : '',
    to: long ? short(long.to.name) : '',
    late: null,
    cancelled: false,
  };
  if (booked && (booked.cancelled || (booked.live && booked.live.landCancelled))) return { ...base, cancelled: true };
  // En inställd eller kortad del, eller ett omdirigerat flyg: man tog sig fram på något annat sätt.
  if (rides.some((r) => r.cancelled || (r.live && (r.live.endsAt || r.live.diverted)))) return null;
  if (last.live && last.live.arrived) return { ...base, late: Math.max(0, lateMinutes(last.to.time, last.to.rtTime)) };
  if (over || nextStep(trip, now).kind === 'done') return base;
  return null;
}

/** Åren som har minst en genomförd resa, nyast först. */
export function passYears(trips) {
  return [...new Set(trips.filter((t) => !t.cancelled).map((t) => t.date.slice(0, 4)))].sort().reverse();
}

/** I januari visas fjolårets pass först: det är då man delar det. */
export function defaultYear(years, today) {
  const last = String(Number(today.slice(0, 4)) - 1);
  return today.slice(5, 7) === '01' && years.includes(last) ? last : years[0] || '';
}

/** Årets siffror, eller null utan en enda resa. */
export function yearPass(trips, year) {
  const mine = trips.filter((t) => t.date.startsWith(`${year}-`));
  const done = mine.filter((t) => !t.cancelled).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (done.length === 0) return null;
  const known = done.filter((t) => Number.isFinite(t.late));
  const late = known.filter((t) => t.late > ON_TIME_MAX);
  const worst = late.reduce((w, t) => (!w || t.late > w.late ? t : w), null);
  const count = new Map();
  for (const t of done) if (t.to && t.kind !== 'transit') count.set(t.to, (count.get(t.to) || 0) + 1);
  return {
    year,
    trips: done.length,
    known: known.length,
    onTime: known.length - late.length,
    lateMinutes: late.reduce((n, t) => n + t.late, 0),
    worst: worst ? { kind: worst.kind, what: worst.what, late: worst.late } : null,
    cancelled: mine.length - done.length,
    flights: done.filter((t) => t.kind === 'flight').length,
    places: [...count].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'sv')),
    first: done[0].date,
    dates: done.map((t) => t.date),
  };
}

/** Linjen över året: från första resans månad till årets slut, med ett streck per resdag (0–1). */
export function passLine(pass) {
  const from = Math.min(Number(pass.first.slice(5, 7)) - 1, 10);
  const start = Date.UTC(Number(pass.year), from, 1);
  const end = Date.UTC(Number(pass.year) + 1, 0, 1);
  const pos = (ms) => (ms - start) / (end - start);
  const months = [];
  for (let m = from; m < 12; m += 1) months.push({ month: m, at: pos(Date.UTC(Number(pass.year), m, 1)) });
  const ticks = [...new Set(pass.dates)].map((d) => pos(Date.parse(`${d}T12:00:00Z`)));
  return { months, ticks };
}

function duration(min, lang) {
  if (min < 120) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h} ${lang === 'en' ? 'h' : 'tim'}${m ? ` ${m} min` : ''}`;
}

/** Passets texter, samma i bilden, i bildens alt-text och i appen. */
export function passText(pass, lang = 'sv', { places = true } = {}) {
  const sv = lang !== 'en';
  const name = (w) =>
    !/^\d+[A-Za-z]?$/.test(w.what) ? w.what : w.kind === 'train' ? `${sv ? 'Tåg' : 'Train'} ${w.what}` : `${sv ? 'Linje' : 'Line'} ${w.what}`;
  const verdict = pass.lateMinutes
    ? sv
      ? `${duration(pass.lateMinutes, lang)} sent. Inte du.`
      : `${duration(pass.lateMinutes, lang)} late. Not you.`
    : pass.known
      ? sv
        ? 'Allt i tid. Du med.'
        : 'All on time. So were you.'
      : sv
        ? 'Du kom fram.'
        : 'You got there.';
  const rows = [];
  if (pass.known) rows.push([sv ? 'I tid' : 'On time', sv ? `${pass.onTime} av ${pass.known}` : `${pass.onTime} of ${pass.known}`]);
  if (pass.worst) rows.push([sv ? 'Mest försenad' : 'Most delayed', `${name(pass.worst)}, ${duration(pass.worst.late, lang)}`]);
  if (pass.cancelled) rows.push([sv ? 'Inställda' : 'Cancelled', String(pass.cancelled)]);
  if (pass.flights) rows.push([sv ? 'Flyg' : 'Flights', String(pass.flights)]);
  const top = places ? pass.places.slice(0, 3) : [];
  if (top.length) rows.push([sv ? 'Oftast till' : 'Mostly to', top.map((p) => p.name).join(', ')]);
  return {
    title: sv ? `Mitt ${pass.year}` : `My ${pass.year}`,
    big: String(pass.trips),
    unit: sv ? (pass.trips === 1 ? 'resa' : 'resor') : pass.trips === 1 ? 'trip' : 'trips',
    verdict,
    rows,
  };
}
