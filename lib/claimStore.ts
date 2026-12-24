/**
 * Ersättning att söka, sparat bara i webbläsaren (localStorage). Tåget eller resan försvinner ur
 * Min resa när den är framme, men man har två månader på sig att söka: därför ligger kravet kvar.
 */
import { dropEstimate, finishClaim, keepClaim, openClaims, pruneClaims, type AirportSpot, type Claim } from './claims.mjs';
import { track } from './track';

const KEY = 'alltiditid:ersattning';
/** Händelsen som säger till Min resa att listan ändrats. */
export const CLAIMS_EVENT = 'alltiditid:ersattning';

export function claimToday(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function load(): Claim[] {
  try {
    return pruneClaims(JSON.parse(window.localStorage.getItem(KEY) || '[]'), claimToday());
  } catch {
    return [];
  }
}

function store(list: Claim[]) {
  try {
    if (list.length) window.localStorage.setItem(KEY, JSON.stringify(list));
    else window.localStorage.removeItem(KEY);
    window.dispatchEvent(new Event(CLAIMS_EVENT));
  } catch {
    // Privat läge: kravet syns på resans kort men sparas inte.
  }
}

export function loadOpenClaims(skip: string[] = []): Claim[] {
  return openClaims(load(), claimToday(), skip);
}

export function saveClaim(claim: Claim): void {
  const before = load();
  const known = before.find((c) => c.id === claim.id);
  if (!known) track('funktion', 0, claim.kind === 'flight' ? 'ersattning_flyg' : 'ersattning_resa');
  const next = keepClaim(before, claim);
  if (JSON.stringify(next) !== JSON.stringify(before)) store(next);
}

/** Resan blev inte tillräckligt sen till slut: prognosens krav tas bort. */
export function dropEstimatedClaim(id: string): void {
  const before = load();
  const next = dropEstimate(before, id);
  if (next.length !== before.length) store(next);
}

/** Sökt, eller inte aktuellt: raden försvinner och kommer inte tillbaka. */
export function removeClaim(claim: Claim): void {
  store(finishClaim(keepClaim(load(), claim), claim.id));
}

export function claimIsDone(id: string): boolean {
  return load().some((c) => c.id === id && c.done);
}

let airports: Promise<Record<string, AirportSpot>> | null = null;
/** Flygplatsernas lägen (90 kB), hämtas bara när ett flyg är inställt eller mycket sent. */
export function loadAirportSpots(): Promise<Record<string, AirportSpot>> {
  airports ||= fetch('/flygplatser.json')
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
    .catch(() => {
      airports = null;
      return {};
    });
  return airports;
}
