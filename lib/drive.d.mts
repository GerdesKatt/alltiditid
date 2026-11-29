export function roundPoint(p: { lat: number; lon: number }, decimals: number): { lat: number; lon: number } | null;
export function parseRoute(data: unknown): { minutes: number; km: number | null } | null;
export function crowKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number;
export const MAX_DRIVE_KM: number;
export function parseOsrmRoute(data: unknown): { minutes: number; km: number | null } | null;
