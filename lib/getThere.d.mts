import type { Anchor } from './ticket.mjs';
import type { PlannedTrip, PlanTrip } from './plannedTrip';
export function needsAccess(planned: PlannedTrip | null | undefined): boolean;
export function anchorFromTrip(trip: PlanTrip): Anchor | null;
export function onwardOf(trip: PlanTrip): PlanTrip | null;
export function withAccess(planned: PlannedTrip, feeder: PlanTrip | null, access: NonNullable<PlannedTrip['access']>): PlannedTrip;
export function stationBy(anchor: Anchor, liveDep?: string): number;
export function resetAccess(planned: PlannedTrip): PlannedTrip;
