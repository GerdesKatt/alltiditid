import type { Airport } from './flights.mjs';
import type { BoardDirection, Flight } from './types';
export const HUB_AIRLINE: { name: string; phone: string };
export function timetableSource(iata: string): string;
export function servesAirport(airport: Airport, f: Flight): boolean;
export function hubBoard(airport: Airport, hub: Airport, direction: BoardDirection, flights: Flight[], nowLocal: string, graceMin?: number): Flight[];
