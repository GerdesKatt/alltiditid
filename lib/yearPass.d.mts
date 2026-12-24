import type { PlannedTrip, PlanTrip } from './plannedTrip';

export type PassTrip = {
  id: string;
  /** 'YYYY-MM-DD' */
  date: string;
  kind: 'train' | 'transit' | 'flight';
  what: string;
  from: string;
  to: string;
  /** Minuter sent, null när ingen livetid fanns. */
  late: number | null;
  cancelled: boolean;
};
export type YearPass = {
  year: string;
  trips: number;
  known: number;
  onTime: number;
  lateMinutes: number;
  worst: { kind: PassTrip['kind']; what: string; late: number } | null;
  cancelled: number;
  flights: number;
  places: { name: string; n: number }[];
  first: string;
  dates: string[];
};
export type PassText = { title: string; big: string; unit: string; verdict: string; rows: [string, string][] };

export const ON_TIME_MAX: number;
export function trainTripId(number: string, date: string): string;
export function flightTripId(flightId: string, scheduledAt: string): string;
export function validTrips(list: unknown): PassTrip[];
export function keepTrip(list: PassTrip[], trip: PassTrip): PassTrip[];
export function tripsFromReceipts(notes: unknown, keys: unknown): PassTrip[];
export function tripFromPlan(planned: PlannedTrip, trip: PlanTrip, now: number, over?: boolean): PassTrip | null;
export function passYears(trips: PassTrip[]): string[];
export function defaultYear(years: string[], today: string): string;
export function yearPass(trips: PassTrip[], year: string): YearPass | null;
export function passLine(pass: YearPass): { months: { month: number; at: number }[]; ticks: number[] };
export function passText(pass: YearPass, lang?: 'sv' | 'en', opts?: { places?: boolean }): PassText;
