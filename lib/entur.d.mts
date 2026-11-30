export const ENTUR_PREFIX: string;
export const ENTUR_JP: string;
export const ENTUR_GEOCODER: string;
export const ENTUR_CLIENT: string;
export const ENTUR_CREDIT: string;
export function enturStopId(stopId: unknown): string;
export function enturBoardQuery(id: string, direction: string, count?: number): { query: string; variables: Record<string, unknown> };
export function enturBoard(data: unknown, direction: string, nowLocal: string, toLocal: (iso: string) => string): Record<string, unknown>[];
export function enturHits(geojson: unknown, q: string, limit?: number): { id: string; name: string; place?: string; modes?: string[] }[];
