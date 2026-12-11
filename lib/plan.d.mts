import type { PlanTrip, StartAlt } from './plannedTrip';

export const LONG_WALK_MINUTES: number;
export function startAlternative(trip: PlanTrip, trips: PlanTrip[]): StartAlt | null;
export function latestOfSameRide(trips: PlanTrip[]): PlanTrip[];
export function appendTrips(old: PlanTrip[], more: PlanTrip[]): PlanTrip[];
export function laterFrom(trips: PlanTrip[]): { date: string; time: string } | null;
