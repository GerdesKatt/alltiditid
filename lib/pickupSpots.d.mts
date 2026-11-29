export const AIRPORT_PICKUP: Record<string, { lat: number; lon: number }>;
export function exitMinutes(flight: { domestic?: boolean } | null | undefined): number;
export function flightPickupLink(f: { flightId: string; airport: string; scheduledAt: string }, origin?: string): string | null;
export function readFlightLink(params: URLSearchParams): { flightId: string; airport: string; scheduledAt: string } | null;
