import type { PlanTrip } from './plannedTrip';
import type { TrainLive } from './trainLive.mjs';
export function lineNumber(line: string): string;
export function pickRideTrip(departures: unknown[], at: string, line: string): { id: string; date: string } | null;
export function followable(leg: unknown): boolean;
export function ridesToFollow(rides: any[], now: number, ms: (p: any) => number): number[];
export function rideLiveFromTrip(stops: unknown[], leg: any): TrainLive | null;
export function withRidesLive(trip: PlanTrip, lives: Record<number, TrainLive | null>): PlanTrip;
