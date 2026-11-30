import type { LatLon } from './roadEvents.mjs';
export type RoadConditionItem = { id: string; code: number; text: string; warnings: string[]; causes: string[]; road: string; place: string; line: LatLon[] };
export const CONDITION_NEAR_M: number;
export function parseRoadConditions(items: unknown, nowMs?: number): RoadConditionItem[];
export function conditionAlong(route: LatLon[], conditions: RoadConditionItem[], maxM?: number): Omit<RoadConditionItem, 'line'> | null;
