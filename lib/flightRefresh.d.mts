export const FLIGHT_REFRESH_NIGHT: number;
export const FLIGHT_REFRESH_QUIET: number;
export const FLIGHT_REFRESH_NORMAL: number;
export const FLIGHT_REFRESH_PEAK: number;
export function isFlightPeak(hour: number): boolean;
export function flightCacheSeconds(
  hour: number,
  budget?: { used?: number | null; limit?: number; dayFraction?: number }
): number;
