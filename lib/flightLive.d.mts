export function pickArrival<T extends { flightId: string; scheduledAt: string }>(flights: T[], flightId: string, depAt: string): T | null;
export function landing(f: unknown): { arrSched: string; arrDate: string; arrRt: string; arrived: boolean; landCancelled: boolean } | null;
