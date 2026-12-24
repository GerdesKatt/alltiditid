/** Resorna till årspasset, sparade bara i webbläsaren (localStorage). Reglerna finns i lib/yearPass.mjs. */
import { keepTrip, tripsFromReceipts, validTrips, type PassTrip } from './yearPass.mjs';

const KEY = 'alltiditid:arspass';
/** Kvittona som sparades före årspasset (lib/receipts.ts). */
const OLD_KEYS = 'alltiditid:framme';
const OLD_NOTES = 'alltiditid:framme-vecka';
const MAX = 2000;
/** Händelsen som säger till Min resa att en resa kommit till. */
export const PASS_EVENT = 'alltiditid:arspass';

function read(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) || '[]');
  } catch {
    return [];
  }
}

function store(before: PassTrip[], next: PassTrip[]) {
  if (JSON.stringify(before) === JSON.stringify(next)) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next.slice(-MAX)));
    window.dispatchEvent(new Event(PASS_EVENT));
  } catch {
    // Privat läge: resan räknas inte.
  }
}

/** Alla resor, även kvittona från före årspasset. */
export function loadPassTrips(): PassTrip[] {
  return validTrips(read(KEY)).reduce(keepTrip, tripsFromReceipts(read(OLD_NOTES), read(OLD_KEYS)));
}

/** Resan är framme eller inställd: sparas, eller uppdateras när mer blir känt. */
export function savePassTrip(trip: PassTrip): void {
  const before = validTrips(read(KEY));
  store(before, keepTrip(before, trip));
}

/** En resa som gått ut utan att appen var öppen: räknas, men skriver aldrig över det vi vet. */
export function savePassedTrip(trip: PassTrip): void {
  const before = validTrips(read(KEY));
  if (!before.some((t) => t.id === trip.id)) store(before, [...before, trip]);
}
