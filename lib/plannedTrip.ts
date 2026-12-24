/**
 * En planerad resa från reseplaneraren, sparad som Min resa. Bara i den egna webbläsaren.
 * Resan tas bort av sig själv när den är framme sedan en timme.
 */
import type { Anchor } from './ticket.mjs';
import { savePassedTrip } from './passStore';
import { track } from './track';
import { tripFromPlan } from './yearPass.mjs';

/** En störning på en del av resan: rubriken, och när den finns hela texten och hållplatserna. */
export type LegNote = { text: string; from: string; detail?: string; stops?: string[] };

export type PlanPoint = { name: string; time: string; rtTime: string; track: string; date?: string; rtDate?: string; id?: string };
export type PlanLeg =
  | { kind: 'walk'; from: PlanPoint; to: PlanPoint; minutes: number; meters: number; transfer?: boolean; wait?: number }
  | {
      kind: 'ride';
      mode: string;
      line: string;
      /** Tågnumret hos ResRobot, för statistiken över ankomster. */
      trainNumber?: string;
      direction: string;
      operator?: string;
      /** Bolaget i kortform, t.ex. SL eller SJ. */
      agency?: string;
      from: PlanPoint;
      to: PlanPoint;
      minutes: number;
      cancelled: boolean;
      /** Ersättningstrafik eller extratur (ResRobot JourneyStatus). */
      replacement?: boolean;
      extra?: boolean;
      /** Måste beställas i förväg (anropsstyrd trafik). */
      booking?: boolean;
      wheelchairLift?: boolean;
      /** Störningar som gäller när delen går (lib/legNotes.mjs), högst två. */
      notes?: LegNote[];
      /** Den bokade biljetten (tåg eller flyg) som resten av resan byggs runt. */
      anchor?: boolean;
      /** Biljettens läge från Trafikverket, när tåget följs live (sparas inte). */
      live?: RideLive;
    };
/** Har tåget gått, kommit fram, saknas ny tid, och varför (t.ex. "Olycka"). */
export type RideLive = { departed: boolean; arrived: boolean; unknown: boolean; reason: string; where: string; cancelled?: boolean; endsAt?: string; busFrom?: string; busAtStart?: string; noBoarding?: boolean; noAlighting?: boolean; prelim?: boolean; stale?: boolean; landCancelled?: boolean; diverted?: boolean; gateText?: string; km?: number | null; product?: string; owner?: string };
export type PlanTrip = {
  dep: string;
  arr: string;
  depDate: string;
  arrDate: string;
  minutes: number;
  changes: number;
  /** Ett byte hinns inte längre med de levande tiderna (eller ResRobot reachable=false). */
  unreachable?: boolean;
  legs: PlanLeg[];
};
/** Reserven om man missar första linjen: "Missar du den här, ta 07:58". */
export type TicketBackup = { dep: string; line: string; from: string; leg?: PlanLeg };
export type PlannedTrip = {
  to: string;
  from: string;
  trip: PlanTrip;
  savedAt: number;
  /** Resan byggd runt en bokad biljett. */
  anchor?: Anchor;
  backup?: TicketBackup | null;
  /** Ett annat sätt att börja: bussen i stället för en lång promenad. */
  startAlt?: StartAlt | null;
  /** Hur man tar sig till första tåget: kollektivt (resan dit ligger i trip) eller bil. */
  access?: { kind: 'transit' | 'car'; from?: { lat: number; lon: number }; to?: { lat: number; lon: number } };
};
export type StartAlt = { line: string; direction: string; from: string; dep: string; walk: number; mode: string };

const KEY = 'alltiditid:planerad-resa';

/** "2026-11-27" + "07:12" → millisekunder, i svensk tid (telefonens klocka). */
export function at(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, h || 0, min || 0).getTime();
}

export function loadPlannedTrip(now = Date.now()): PlannedTrip | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PlannedTrip;
    if (!p || !p.trip || !p.trip.legs) return null;
    let done = at(p.trip.arrDate || p.trip.depDate, p.trip.arr);
    // Äldre sparade nattresor har ankomstdag = avgångsdag: framme före avgång betyder dygnet efter.
    const start = at(p.trip.depDate, p.trip.dep);
    if (Number.isFinite(start) && done < start) done += 24 * 60 * 60_000;
    // Ett tåg som följs live kan bli timmar sent: kortet släpper det när tåget har kommit.
    const keep =
      p.anchor && p.anchor.kind === 'train' && !p.anchor.manual
        ? 6 * 60 * 60_000
        : p.anchor && p.anchor.kind === 'flight' && p.anchor.toAirport
        ? 16 * 60 * 60_000
        : 60 * 60_000;
    if (Number.isFinite(done) && now > done + keep) {
      // Appen var stängd när resan var framme: den räknas ändå i årspasset, utan försening.
      const passed = tripFromPlan(p, p.trip, now, true);
      if (passed) savePassedTrip(passed);
      window.localStorage.removeItem(KEY);
      return null;
    }
    return p;
  } catch {
    return null;
  }
}

/** `quiet`: en ändring av en redan sparad resa räknas inte som en ny. */
export function storePlannedTrip(p: PlannedTrip | null, quiet = false) {
  if (p && !quiet) track('nyckel', 0, 'planera_resa');
  try {
    if (p) window.localStorage.setItem(KEY, JSON.stringify(p));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Privat läge: resan gäller bara den här visningen.
  }
}

/** Tre timmar före avgång blir den planerade resan det stora blocket; innan dess en kompakt rad. */
export const NEAR_MS = 3 * 60 * 60_000;
export function isNear(p: PlannedTrip, now = Date.now()): boolean {
  return at(p.trip.depDate, p.trip.dep) - now <= NEAR_MS;
}

/** "i dag", "i morgon", "fre 28 nov" */
export function dayLabel(date: string, now: number, lang: 'sv' | 'en'): string {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const diff = Math.round((at(date, '00:00') - start.getTime()) / 86_400_000);
  if (diff === 0) return lang === 'en' ? 'today' : 'i dag';
  if (diff === 1) return lang === 'en' ? 'tomorrow' : 'i morgon';
  return new Date(at(date, '12:00')).toLocaleDateString(lang === 'en' ? 'en-GB' : 'sv-SE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}
