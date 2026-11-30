export const SMHI_WARNINGS: string;
export function inGeometry(lat: number, lon: number, geometry: unknown): boolean;
export function activeWarnings(list: unknown, nowMs?: number): { id: string; level: number; text: string; textEn: string; geometry: unknown }[];
export function warningsAt(warnings: unknown[], lat: number, lon: number, max?: number): { id: string; level: number; text: string; textEn: string }[];
