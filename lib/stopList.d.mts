export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number;
export function slugify(name: string): string;
export function cleanName(raw: string): string;
export function buildStopList(groups: unknown[], limit?: number, keep?: Iterable<string>): unknown[];
