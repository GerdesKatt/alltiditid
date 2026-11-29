/**
 * "Hur tar du dig till stationen?" (Nils 29 nov 2026): en tågresa sparad för hand under
 * Min resa får samma planering som "Jag har en biljett". Tåget blir biljetten (följs live),
 * och resan dit räknas baklänges: kollektivt med reseplaneraren, med bil med Hämtas motor.
 * Rena funktioner, testade i test/getthere.test.mjs.
 */
import { at, ticketTrip, trainMargin } from './ticket.mjs';

/** Första delen är ett tåg, och inget sätt att ta sig dit är valt: då frågar kortet. */
export function needsAccess(planned) {
  if (!planned || planned.anchor || planned.access) return false;
  const first = planned.trip && planned.trip.legs && planned.trip.legs[0];
  return Boolean(first && first.kind === 'ride' && first.mode === 'train');
}

/** Tåget som biljett: nummer ur linjen ("Snabbtåg 529"), marginal efter stationens storlek. */
export function anchorFromTrip(trip) {
  const ride = trip && trip.legs && trip.legs[0];
  if (!ride || ride.kind !== 'ride') return null;
  const number = (String(ride.line || '').match(/(\d{1,6})\s*$/) || [])[1] || '';
  const date = ride.from.date || trip.depDate;
  return {
    kind: 'train',
    number,
    label: number ? `Tåg ${number}` : String(ride.line || 'Tåget'),
    ...(ride.operator ? { operator: ride.operator } : {}),
    date,
    dep: ride.from.time,
    from: ride.from.name,
    ...(ride.from.track ? { track: ride.from.track } : {}),
    to: ride.to.name,
    arr: ride.to.time,
    arrDate: ride.to.date || trip.arrDate || date,
    margin: trainMargin(ride.from.name),
    ...(number ? {} : { manual: true }),
  };
}

/** Resten av den sparade resan efter tåget, som en resa vidare (eller null). */
export function onwardOf(trip) {
  const rest = (trip.legs || []).slice(1);
  if (!rest.some((l) => l.kind === 'ride')) return null;
  const firstRide = rest.find((l) => l.kind === 'ride');
  return {
    dep: firstRide.from.time,
    depDate: firstRide.from.date || trip.depDate,
    arr: trip.arr,
    arrDate: trip.arrDate || trip.depDate,
    minutes: 0,
    changes: 0,
    legs: rest,
  };
}

/**
 * Den sparade resan med tåget som biljett och, om det finns, resan dit först.
 * @param {any} planned
 * @param {any} feeder resan till stationen, eller null (bil, eller redan där)
 * @param {{ kind: 'transit' | 'car', from?: { lat: number, lon: number }, to?: { lat: number, lon: number } }} access
 */
export function withAccess(planned, feeder, access) {
  const anchor = anchorFromTrip(planned.trip);
  if (!anchor) return planned;
  const trip = ticketTrip(feeder, anchor, onwardOf(planned.trip));
  return { ...planned, trip, anchor, backup: null, startAlt: null, access };
}

/** Senast på stationen: tågets tid (live om det finns) minus marginalen. */
export function stationBy(anchor, liveDep) {
  const dep = /^\d{2}:\d{2}$/.test(String(liveDep || '')) ? liveDep : anchor.dep;
  return at(anchor.date, dep) - anchor.margin * 60_000;
}

/** Tillbaka till frågan: resan börjar åter vid tåget, utan resan dit och utan valet. */
export function resetAccess(planned) {
  const legs = (planned.trip && planned.trip.legs) || [];
  const i = legs.findIndex((l) => l.kind === 'ride' && l.anchor);
  if (i < 0) return { ...planned, anchor: undefined, access: undefined };
  const rest = legs.slice(i).map((l, n) => (n === 0 ? { ...l, anchor: undefined } : l));
  const first = rest[0];
  return {
    ...planned,
    anchor: undefined,
    access: undefined,
    backup: null,
    trip: {
      ...planned.trip,
      dep: first.from.time,
      depDate: first.from.date || planned.trip.depDate,
      changes: Math.max(0, rest.filter((l) => l.kind === 'ride').length - 1),
      legs: rest,
    },
  };
}
