/**
 * Motorn bakom "Åk senast 17:42" (Hämta) och "Gå 06:12" (flyget): ett klockslag som räknas
 * baklänges från en tid som rör sig, och som inte får hoppa fram och tillbaka.
 *
 * En enda regel för förseningar (juryn 29 nov 2026), som Hämta, Min resa och Flyg använder:
 * - En tidigare tid är den farliga riktningen. Den visas direkt och sägs ut ("Tidigare än nyss").
 * - En senare tid visas först när den har legat fast i två hämtningar i rad. Tåg kör ikapp och
 *   flygbolag tar igen tid, så en försening som krymper får aldrig ha flyttat tiden för tidigt.
 * - Skillnader under 3 minuter syns inte.
 * - De sista 20 minuterna före klockslaget flyttas det aldrig senare.
 * Rena funktioner, så att de går att testa utan nät (test/leaveby.test.mjs).
 */
import { parseStockholm, stockholmClock } from './sweTime.mjs';

export const MIN_SHIFT_MIN = 3;
export const FREEZE_LATER_MIN = 20;
/** Hur länge raden "Tidigare än nyss" står kvar. */
export const EARLIER_NOTICE_MS = 90_000;
/** Marginal för att parkera och gå till perrongen, och för flygplatsens hämtzon. */
export const PICKUP_MARGIN = { station: 5, airport: 10 };

const MIN = 60_000;

/**
 * Klockslaget: målet minus restiden och marginalen.
 * @param {{ targetMs: number, travelMin: number, marginMin?: number }} p
 */
export function leaveByMs({ targetMs, travelMin, marginMin = 0 }) {
  if (!Number.isFinite(targetMs) || !Number.isFinite(travelMin)) return null;
  return targetMs - (Math.max(0, travelMin) + Math.max(0, marginMin)) * MIN;
}

/**
 * @typedef {{ shownMs: number, pendingMs?: number | null, earlierFromMs?: number | null, earlierAt?: number | null }} Steady
 */

/**
 * Nästa visade klockslag, givet det som visas nu och det som just räknats fram.
 * @param {Steady | null} prev
 * @param {number | null} candidateMs
 * @param {number} nowMs
 * @returns {Steady | null}
 */
export function steadyNext(prev, candidateMs, nowMs) {
  if (!Number.isFinite(candidateMs)) return prev || null;
  if (!prev || !Number.isFinite(prev.shownMs)) return { shownMs: candidateMs, pendingMs: null, earlierFromMs: null, earlierAt: null };
  const keepNotice = prev.earlierAt && nowMs - prev.earlierAt < EARLIER_NOTICE_MS;
  const base = { ...prev, earlierFromMs: keepNotice ? prev.earlierFromMs : null, earlierAt: keepNotice ? prev.earlierAt : null };
  const diff = candidateMs - prev.shownMs;
  if (Math.abs(diff) < MIN_SHIFT_MIN * MIN) return { ...base, pendingMs: null };
  if (diff < 0) {
    return { shownMs: candidateMs, pendingMs: null, earlierFromMs: prev.shownMs, earlierAt: nowMs };
  }
  // Senare: aldrig under de sista 20 minuterna, och bara när två hämtningar säger samma sak.
  if (nowMs >= prev.shownMs - FREEZE_LATER_MIN * MIN) return { ...base, pendingMs: null };
  if (Number.isFinite(prev.pendingMs) && Math.abs(candidateMs - prev.pendingMs) < MIN_SHIFT_MIN * MIN) {
    return { ...base, shownMs: candidateMs, pendingMs: null };
  }
  return { ...base, pendingMs: candidateMs };
}

/** Visas raden "Tidigare än nyss" fortfarande? */
export function earlierNotice(steady, nowMs) {
  if (!steady || !Number.isFinite(steady.earlierFromMs) || !Number.isFinite(steady.earlierAt)) return null;
  return nowMs - steady.earlierAt < EARLIER_NOTICE_MS ? steady.earlierFromMs : null;
}

/**
 * Läget i förhållande till klockslaget: 'early' (gott om tid), 'soon' (inom 10 min),
 * 'now' (dags nu, upp till 5 min efter) och 'late' (passerat).
 */
export function leaveStage(leaveMs, nowMs) {
  if (!Number.isFinite(leaveMs)) return 'early';
  const left = (leaveMs - nowMs) / MIN;
  if (left > 10) return 'early';
  if (left > 0) return 'soon';
  if (left > -5) return 'now';
  return 'late';
}

/** "HH:MM" i svensk tid, oavsett telefonens tidszon. */
export function clock(ms) {
  return Number.isFinite(ms) ? stockholmClock(ms) : '';
}

/** "2026-11-29" + "18:05" (svensk tid) → millisekunder. */
export function atLocal(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || !/^\d{2}:\d{2}$/.test(String(time || ''))) return NaN;
  const ms = parseStockholm(`${date}T${time}`);
  return ms === null ? NaN : ms;
}
