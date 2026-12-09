export type PageDisruption = {
  id: string;
  from: string;
  title: string;
  titleEn?: string;
  text: string;
  lines: string[];
  stops: string[];
  start?: number;
  end?: number;
  phase: 'now' | 'planned';
  severity: number;
  /** Regionalt trafikbolags län, t.ex. "Skåne" (lib/serviceAlerts.mjs). */
  region?: string;
  /** Stationernas lägen [lat, lon] (järnvägen). */
  pts?: [number, number][];
  /** Varningsområdets ytterkanter [syd, väst, nord, öst] (SMHI). */
  bbox?: [number, number, number, number];
};
export const PLANNED_DAYS: number;
export function phaseOf(start: number | null, end: number | null, nowMs: number): '' | 'now' | 'planned';
export function slLineLabel(line: unknown): string;
export function parseSlDeviations(list: unknown, nowMs?: number): PageDisruption[];
export function parseVtSituations(list: unknown, nowMs?: number): PageDisruption[];
export function railItems(messages: unknown, nameOf?: (sig: string) => string, nowMs?: number, pointOf?: (sig: string) => { lat?: number; lon?: number } | null): PageDisruption[];
export function bboxOf(geometry: unknown): [number, number, number, number] | null;
export function weatherItems(warnings: unknown, nowMs?: number): PageDisruption[];
export function sortItems(items: PageDisruption[]): PageDisruption[];
export function matchesQuery(item: PageDisruption, query: string): boolean;
export const NEAR_KM: number;
export type NearPlace = { point: { lat: number; lon: number }; name: string; nearStops: Set<string> };
export function fold(s: unknown): string;
export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number;
export function isNear(item: PageDisruption, place: NearPlace | null): boolean;
export function smartMatch(item: PageDisruption, query: string, place?: NearPlace | null): boolean;
export function placeFromStops(query: string, stops: { name: string; place?: string; lat: number; lon: number; daily?: number }[]): NearPlace | null;
export function withNearStops(point: { lat: number; lon: number }, name: string, stops: { name: string; lat: number; lon: number }[]): NearPlace;
export function whenClock(atMs: number, nowMs: number, lang?: string): string;
export function whenText(item: PageDisruption, nowMs: number, lang?: string): string;
