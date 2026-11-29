export function stationByName(list: { name: string; lat: number; lon: number; daily?: number }[] | null | undefined, name: string): { lat: number; lon: number; name: string } | null;
export function directionsLink(from: { lat: number; lon: number }, to: { lat: number; lon: number }): string;
export function durationText(min: number, lang?: string): string;
export function stationKey(name: string): string;
