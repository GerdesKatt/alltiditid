export const SHORT_ROUTE_KM: number;
export function routeKm(stops: { lat?: number; lon?: number }[] | undefined | null): number | null;
export function isLongRoute(train?: { km?: number | null; product?: string; operator?: string }): boolean;
export function compensationThreshold(long: boolean): number;
export function compensationShare(delay: number, long: boolean): number;
