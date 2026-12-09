/**
 * Flyget följs fram till landning (Nils 8 dec 2026): efter avgång läses ankomsttavlan på
 * flygplatsen dit, så att kortet kan säga "Landar 09:55" och sedan "Landat". Bra för den
 * som hämtar. Rena funktioner, testas i test/flightlive.test.mjs.
 */

const localMs = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(s || ''));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN;
};

/**
 * Flyget på ankomsttavlan: samma flightnummer, planerad ankomst efter avgången och inom 16 h.
 * @param {{ flightId: string, scheduledAt: string }[]} flights
 * @param {string} flightId
 * @param {string} depAt avgång 'YYYY-MM-DDTHH:MM'
 */
export function pickArrival(flights, flightId, depAt) {
  const dep = localMs(depAt);
  const hits = (Array.isArray(flights) ? flights : []).filter((f) => {
    if (!f || f.flightId !== flightId) return false;
    const a = localMs(f.scheduledAt);
    return Number.isFinite(dep) ? a > dep && a - dep <= 16 * 3600_000 : true;
  });
  return hits.sort((a, b) => localMs(a.scheduledAt) - localMs(b.scheduledAt))[0] || null;
}

/**
 * Landningen som livedata för biljetten.
 * @param {{ scheduledAt: string, scheduledTime?: string, expectedAt?: string, newTime?: string, status?: string, done?: boolean }} f
 */
export function landing(f) {
  if (!f) return null;
  const sched = f.scheduledTime || String(f.scheduledAt).slice(11, 16);
  const expected = f.newTime || (f.expectedAt ? String(f.expectedAt).slice(11, 16) : '');
  return {
    arrSched: sched,
    arrDate: String(f.scheduledAt).slice(0, 10),
    arrRt: expected && expected !== sched ? expected : '',
    arrived: Boolean(f.done),
    landCancelled: f.status === 'cancelled',
    ...(f.diverted || /omdirigera|diverted/i.test(String(f.statusText || '')) ? { diverted: true } : {}),
  };
}
