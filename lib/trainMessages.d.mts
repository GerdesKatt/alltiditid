export type TrainMessage = { id: string; header: string; text: string; reason: string; signatures: string[]; start?: number; end?: number };
export const MAX_STATION_MESSAGES: number;
export function shortText(text: unknown, max?: number): string;
export function parseTrainMessages(items: unknown, nowMs?: number): TrainMessage[];
export function parseOperativeEvents(items: unknown, nowMs?: number, horizonMs?: number): TrainMessage[];
export function messagesForStation(messages: TrainMessage[], signature: string, max?: number, nowMs?: number): { id: string; text: string }[];
