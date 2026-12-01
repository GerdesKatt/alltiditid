export function tvQueryLabel(body: unknown): string;
export function createBadQueryMemo(ttlMs?: number, max?: number): {
  isBad(query: string, now?: number): boolean;
  mark(query: string, now?: number): void;
  size(): number;
};
