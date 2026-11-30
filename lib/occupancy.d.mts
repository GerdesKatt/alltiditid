export type OccupancyLevel = 'seats' | 'few' | 'full';
export function occupancyLevel(status: unknown): OccupancyLevel | '';
export function occupancyText(level: string, lang?: string): string;
