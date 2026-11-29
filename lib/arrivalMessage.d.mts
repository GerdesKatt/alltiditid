export function buildArrivalMessage(
  arrival: { train: string; stop: string; scheduled: string; expected?: string; delay?: number; link?: string },
  lang?: 'sv' | 'en'
): string;
export function pickupLink(p: { number: string; date: string; signature: string; stop: string }, site?: string): string;
