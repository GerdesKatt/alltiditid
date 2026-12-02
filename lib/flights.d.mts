export type Airport = { iata: string; name: string; short: string; waitTimes: boolean; source?: 'avinor'; more?: boolean };
export const AIRPORTS: Airport[];
export function airportByIata(code: string | null | undefined): Airport | null;
export function airportForQuery(text: string, extraWords?: string[]): Airport | null;
export function otherAirports(query?: string): Airport[];
export function utcToLocal(utc: string | null | undefined): string;
export function foldSearch(s: string | null | undefined): string;
export function flightMatches(f: import('./types').Flight, query: string): boolean;
