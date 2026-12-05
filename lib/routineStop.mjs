import { stockholmDay, stockholmHour } from './sweTime.mjs';

/** Så många olika dagar ungefär samma tid innan appen frågar om hållplatsen ska ligga överst. */
export const ROUTINE_DAYS = 2;

/**
 * "Du brukar åka härifrån så här dags": en hållplats vars tavla visats minst två olika dagar
 * inom en timme från tiden nu, de senaste 30 dygnen. Den som redan ligger överst (exclude)
 * eller som man sagt nej till (declined) föreslås inte. Bara ur besöken i webbläsaren.
 * @param {{ id: string, n: string, h: number, t: number }[]} visits
 * @param {string[]} exclude
 * @param {string[]} declined
 * @param {number} now
 * @returns {{ id: string, name: string, days: number } | null}
 */
export function routineStop(visits, exclude = [], declined = [], now = Date.now()) {
  const hour = stockholmHour(now);
  const near = (h) => Math.min(Math.abs(h - hour), 24 - Math.abs(h - hour)) <= 1;
  const skip = new Set([...exclude, ...declined]);
  const byStop = new Map();
  for (const v of visits) {
    if (!v || typeof v.id !== 'string' || now - v.t > 30 * 86_400_000 || v.t > now) continue;
    if (!near(v.h) || skip.has(v.id)) continue;
    const e = byStop.get(v.id) || { id: v.id, name: v.n, days: new Set(), last: 0 };
    e.days.add(stockholmDay(v.t));
    if (v.t >= e.last) {
      e.last = v.t;
      e.name = v.n;
    }
    byStop.set(v.id, e);
  }
  const best = [...byStop.values()]
    .filter((e) => e.days.size >= ROUTINE_DAYS)
    .sort((a, b) => b.days.size - a.days.size || b.last - a.last)[0];
  return best ? { id: best.id, name: best.name, days: best.days.size } : null;
}
