export function journeyLine(
  trip: { depDate: string; legs: Array<{ kind: string; mode?: string; from: { time: string; rtTime?: string; date?: string; rtDate?: string }; to: { time: string; rtTime?: string; date?: string; rtDate?: string } }> },
  now: number
): { fill: number; marks: Array<{ at: number; kind: 'ride' | 'end'; mode?: string }>; start: number; end: number } | null;
