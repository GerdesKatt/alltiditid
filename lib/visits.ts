import type { StopOption } from './types';
import { stockholmDay, stockholmHour } from './sweTime.mjs';
import { activeDays } from './activeDays.mjs';
import { usageSignals } from './usage.mjs';
import { routineStop } from './routineStop.mjs';

/**
 * Vilka hållplatser man tittar på och när på dygnet, för Hem: "dina hållplatser".
 * Bara id, namn, timme och tid, sparat i webbläsaren. Ingenting skickas.
 */
const KEY = 'alltiditid:besok';
const MAX = 300;
const LAST_BOARD_KEY = 'alltiditid:senast-tavla';

type Visit = { id: string; n: string; h: number; t: number };

function read(): Visit[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'string' && typeof x.n === 'string') : [];
  } catch {
    return [];
  }
}

export type VisitResult = {
  /** Antal aktiva dagar senaste veckan när det här var dagens första besök, annars 0. */
  days: number;
  /** För de anonyma räkningarna: dagens och veckans första tavla, och om man var här förra veckan. */
  usage: ReturnType<typeof usageSignals>;
};

/**
 * En tavla visades. Samma hållplats inom tio minuter räknas en gång (då null).
 */
export function recordVisit(stop: StopOption, now = Date.now()): VisitResult | null {
  if (typeof window === 'undefined' || !stop.id) return null;
  const list = read();
  if (list.some((v) => v.id === stop.id && now - v.t < 10 * 60_000)) return null;
  const usage = usageSignals(list, now);
  const today = stockholmDay(now);
  const firstToday = !list.some((v) => stockholmDay(v.t) === today);
  list.push({ id: stop.id, n: stop.name.slice(0, 80), h: stockholmHour(now), t: now });
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
  } catch {
    // Ingen lagring: Hem lär sig inte, och inget räknas (annars blir varje sidvisning en ny användare).
    return null;
  }
  return { days: firstToday ? activeDays(list, now) : 0, usage };
}

/**
 * Dina hållplatser för Hem: bara de du själv valt (stjärnan, eller ja på "Lägg den överst?").
 * Besöken väljer aldrig själva vad som står överst; de ger bara frågan (ren startskärm, 5 dec 2026).
 * Ordningen är din egen; på Hem sorterar positionen dem så att den närmaste kommer först.
 */
export function homeStops(favorites: StopOption[], _now = Date.now(), max = 3): StopOption[] {
  return favorites.slice(0, max);
}

const DECLINED_KEY = 'alltiditid:overst-nej';

function declined(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(DECLINED_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Hållplatsen man brukar åka från så här dags (två olika dagar), att fråga om. Annars null. */
export function suggestedStop(exclude: string[], now = Date.now()): StopOption | null {
  if (typeof window === 'undefined') return null;
  const hit = routineStop(read(), exclude, declined(), now);
  return hit ? { id: hit.id, name: hit.name } : null;
}

/** "Nej tack": frågar aldrig mer om den hållplatsen. */
export function declineSuggestion(id: string): void {
  try {
    window.localStorage.setItem(DECLINED_KEY, JSON.stringify([...declined().filter((x) => x !== id), id].slice(-50)));
  } catch {
    // Ingen lagring: frågan kan komma igen.
  }
}

/** När en tavla senast visades: under tio minuter sedan öppnas den igen, annars Hem. */
export function markBoardShown(now = Date.now()): void {
  try {
    window.localStorage.setItem(LAST_BOARD_KEY, String(now));
  } catch {
    // Ingen lagring.
  }
}

export function boardRecentlyShown(now = Date.now()): boolean {
  try {
    const t = Number(window.localStorage.getItem(LAST_BOARD_KEY) || 0);
    return now - t < 10 * 60_000;
  } catch {
    return false;
  }
}

const POSITION_OK = 'alltiditid:position-ok';
/** Har man sagt ja till positionen en gång används den sedan av sig själv på Hem. */
export function positionAllowed(): boolean {
  try {
    return window.localStorage.getItem(POSITION_OK) === '1';
  } catch {
    return false;
  }
}
export function rememberPositionAllowed(ok: boolean): void {
  try {
    if (ok) window.localStorage.setItem(POSITION_OK, '1');
    else window.localStorage.removeItem(POSITION_OK);
  } catch {
    // Ingen lagring.
  }
}

/** Glöm en hållplats: alla besök tas bort, så att den inte längre dyker upp på Hem. */
export function forgetStop(id: string): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(read().filter((v) => v.id !== id)));
  } catch {
    // Ingen lagring.
  }
}

/** Glöm alla besök (stjärnmärkta hållplatser ligger kvar). */
export function forgetAllVisits(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Ingen lagring.
  }
}
