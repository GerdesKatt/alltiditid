import { savePassedTrip } from './passStore';
import { track } from './track';
import { flightTripId } from './yearPass.mjs';
/**
 * "Mitt flyg": ett sparat avgående flyg som visas under Min resa med terminal, gate,
 * boarding och när man senast bör vara vid säkerhetskontrollen. Försvinner av sig
 * själv några timmar efter avgång. Sparas bara i webbläsaren.
 */
/** `expectedAt`: senaste nya avgångstiden, så att ett flyg som är timmar sent ligger kvar. */
export type MyFlight = { airport: string; flightId: string; scheduledAt: string; expectedAt?: string };

const KEY = 'alltiditid:mitt-flyg';
/** Händelsen som säger till Min resa att flyget sparats eller tagits bort. */
export const MY_FLIGHT_EVENT = 'alltiditid:mitt-flyg';
/** Så länge efter avgången (den nya, när flyget är försenat) får flyget ligga kvar. */
const KEEP_AFTER_MS = 3 * 3600_000;

function localMs(local: string): number {
  // "YYYY-MM-DDTHH:MM" i svensk tid; en timmes fel spelar ingen roll för gallringen.
  return Date.parse(`${local}:00+01:00`);
}

export function loadMyFlight(now = Date.now()): MyFlight | null {
  try {
    const f = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (!f || !/^[A-Z]{3}$/.test(String(f.airport)) || !/^[A-Z0-9]{2,8}$/.test(String(f.flightId))) return null;
    const at = String(f.scheduledAt || '');
    const local = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    const expected = local.test(String(f.expectedAt || '')) ? String(f.expectedAt) : '';
    if (!local.test(at)) return null;
    if (localMs(expected > at ? expected : at) + KEEP_AFTER_MS < now) {
      // Flyget har gått: räknas i årspasset. Utan ny tid vet vi inte om det gick i tid.
      const late = expected > at ? Math.round((localMs(expected) - localMs(at)) / 60_000) : null;
      savePassedTrip({ id: flightTripId(f.flightId, at), date: at.slice(0, 10), kind: 'flight', what: f.flightId, from: f.airport, to: '', late, cancelled: false });
      return null;
    }
    return { airport: f.airport, flightId: f.flightId, scheduledAt: at, ...(expected > at ? { expectedAt: expected } : {}) };
  } catch {
    return null;
  }
}

export function storeMyFlight(f: MyFlight | null): void {
  if (f) track('nyckel', 0, 'folj_flyg');
  try {
    if (f) window.localStorage.setItem(KEY, JSON.stringify(f));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Gäller tills sidan laddas om.
  }
  try {
    window.dispatchEvent(new Event(MY_FLIGHT_EVENT));
  } catch {
    // Ingen händelse utanför webbläsaren.
  }
}

/** Den nya avgångstiden på det sparade flyget. Ingen händelse: kortet som ser den visar den redan. */
export function noteFlightTime(saved: MyFlight, expectedAt: string): void {
  try {
    const f = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (!f || f.flightId !== saved.flightId || f.scheduledAt !== saved.scheduledAt || f.expectedAt === expectedAt) return;
    window.localStorage.setItem(KEY, JSON.stringify({ ...f, expectedAt }));
  } catch {
    // Gäller tills sidan laddas om.
  }
}

export function isMyFlight(saved: MyFlight | null, airport: string, flightId: string, scheduledAt: string): boolean {
  return Boolean(saved && saved.airport === airport && saved.flightId === flightId && saved.scheduledAt === scheduledAt);
}
