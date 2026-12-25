import type { Airport } from './flights.mjs';
import type { BoardDirection, Flight } from './types';
export function airlinePhone(airlineIata: string | undefined): string;
export type LinkAirport = { iata: string; short: string; url: string };
export const LINK_AIRPORTS: LinkAirport[];
export function linkAirports(query?: string): LinkAirport[];
export function timetableSource(iata: string): string;
export function servesAirport(airport: Airport, f: Flight): boolean;
export function hubBoard(airport: Airport, hub: Airport, direction: BoardDirection, flights: Flight[], nowLocal: string, graceMin?: number): Flight[];
