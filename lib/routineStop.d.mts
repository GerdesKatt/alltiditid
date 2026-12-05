export const ROUTINE_DAYS: number;
export function routineStop(
  visits: { id: string; n: string; h: number; t: number }[],
  exclude?: string[],
  declined?: string[],
  now?: number
): { id: string; name: string; days: number } | null;
