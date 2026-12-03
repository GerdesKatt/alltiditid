import type { Flight, SecurityQueue } from './types';
export type GatePlan = {
  boarding: string;
  gateCloses: string;
  walkMin: number;
  walkMax: number;
  queue: number | null;
  atSecurity: string;
  atSecurityBefore: number;
  atSecurityAt: string;
  gateClosesAt: string;
  passport: number;
  bags: boolean;
  bagDropCloses: string;
  atBagDropAt: string | null;
  atBagDrop: string | null;
};
export const GATE_BUFFER: number;
export const PASSPORT_MINUTES: number;
export const BAG_TO_SECURITY: number;
export function outsideSchengen(flight: Flight): boolean;
export function bagDropBefore(flight: Flight): number;
export type GateStage = 'ok' | 'late' | 'closed';
export function localMinus(localIso: string, minutes: number): string;
export function gateClosedByAirport(flight: Flight): boolean;
export function gateStage(flight: Flight, plan: GatePlan | null, nowLocal: string): GateStage;
export function clockMinus(localIso: string, minutes: number): string;
export function gateRules(airlineIata?: string, domestic?: boolean): { boardingBefore: number; closeBefore: number };
export function walkMinutes(airport: string, terminal?: string): [number, number];
export function gatePlan(flight: Flight, airport: string, queueMinutes?: number | null, opts?: { bags?: boolean }): GatePlan | null;
export function queuesForTerminal(queues: SecurityQueue[], terminal?: string): SecurityQueue[];
export function queueNowFor(queues: SecurityQueue[], terminal?: string): number | null;
export function typicalQueueFor(
  forecast: { date?: string; queues?: { name: string; fastTrack?: boolean; hours?: { hour: number; typical: number | null }[] }[] } | null,
  flight: Flight
): number | null;
