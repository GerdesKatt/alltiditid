type Base = {
  id: string;
  /** Resans dag, 'YYYY-MM-DD'. */
  date: string;
  /** "SJ Snabbtåg 535", "Buss 4", "SK1415" */
  what: string;
  from: string;
  to: string;
  sched: string;
  actual: string;
  late: number;
  cancelled: boolean;
  company: string;
  url: string;
  deadline: string;
  done?: boolean;
};
export type TransitClaim = Base & { kind: 'transit'; long: boolean; share: number; reason: string; estimated: boolean };
export type FlightClaim = Base & { kind: 'flight'; atArrival: boolean; euro: number; reason?: undefined; estimated: boolean };
export type Claim = TransitClaim | FlightClaim;
/** [lat, lon, 1 inom EU/EES/Schweiz annars 0] ur public/flygplatser.json */
export type AirportSpot = [number, number, number];
export type FlightRights = { km: number | null; euro: number; half: number; care: number };

export function claimDeadline(date: string): string;
export function shortDate(date: string, lang?: 'sv' | 'en'): string;
export function daysLeft(claim: Pick<Claim, 'deadline'>, today: string): number;
export function transitClaim(trip: {
  id: string;
  date: string;
  what: string;
  from?: string;
  to: string;
  sched?: string;
  actual?: string;
  late?: number;
  cancelled?: boolean;
  estimated?: boolean;
  long?: boolean;
  reason?: string;
  company?: string;
  url: string;
}): TransitClaim | null;
export function airportKm(a?: AirportSpot | null, b?: AirportSpot | null): number | null;
export const FLIGHT_LATE_MIN: number;
export function flightRights(from?: AirportSpot | null, to?: AirportSpot | null): FlightRights | null;
export function flightClaim(f: {
  id: string;
  date: string;
  what: string;
  from: string;
  to: string;
  sched?: string;
  actual?: string;
  late?: number;
  cancelled?: boolean;
  estimated?: boolean;
  atArrival?: boolean;
  rights: FlightRights | null;
  company?: string;
  url: string;
}): FlightClaim | null;
export function lateText(minutes: number, lang?: 'sv' | 'en'): string;
export function claimHeadline(c: Claim, lang?: 'sv' | 'en'): string;
export function claimRight(c: Claim, lang?: 'sv' | 'en'): string;
export function claimCaveat(c: Claim, lang?: 'sv' | 'en'): string;
export function claimFacts(c: Claim, lang?: 'sv' | 'en'): string;
export function keepClaim(list: Claim[], claim: Claim): Claim[];
export function openClaims(list: Claim[], today: string, skip?: string[]): Claim[];
export function finishClaim(list: Claim[], id: string): Claim[];
export function dropEstimate(list: Claim[], id: string): Claim[];
export function pruneClaims(list: Claim[], today: string): Claim[];
