// Hur länge Swedavias flygtavla får ligga i cachen innan servern hämtar en ny.
//
// Gratiskvoten (10 000 anrop i månaden, 150 flyganrop per dygn i koden) är densamma,
// men anropen läggs där resenärerna är: tätt när det är rusning på flygplatserna,
// glest på natten (Arlanda har nattflyg, så det stängs aldrig av helt).
//
// En tavla som någon tittar på hela dygnet kostar då ungefär lika mycket som förut
// (cirka 150 anrop i stället för 144):
//   00–05   var 30:e minut     10 anrop
//   05–06, 21–24  var 15:e     16 anrop
//   06–09, 16–19  var 5:e      72 anrop (rusning)
//   övrig tid  var 10:e        54 anrop
// Går dygnets anrop fortare än planerat faller rusningen tillbaka till var 10:e minut,
// så att kvällen inte blir utan nya tider.

export const FLIGHT_REFRESH_NIGHT = 1800;
export const FLIGHT_REFRESH_QUIET = 900;
export const FLIGHT_REFRESH_NORMAL = 600;
export const FLIGHT_REFRESH_PEAK = 300;

/** Rusning på de svenska flygplatserna, i svensk tid. */
export function isFlightPeak(hour) {
  return (hour >= 6 && hour < 9) || (hour >= 16 && hour < 19);
}

/**
 * @param {number} hour timme i svensk tid (0–23)
 * @param {{ used?: number | null, limit?: number, dayFraction?: number }} [budget]
 *   used = dygnets anrop hittills, dayFraction = hur stor del av kvotdygnet (UTC) som gått.
 */
export function flightCacheSeconds(hour, budget = {}) {
  if (hour < 5) return FLIGHT_REFRESH_NIGHT;
  if (hour < 6 || hour >= 21) return FLIGHT_REFRESH_QUIET;
  if (!isFlightPeak(hour)) return FLIGHT_REFRESH_NORMAL;
  const { used, limit, dayFraction } = budget;
  if (typeof used === 'number' && limit && typeof dayFraction === 'number') {
    const planned = limit * Math.min(1, dayFraction + 0.15);
    if (used > planned) return FLIGHT_REFRESH_NORMAL;
  }
  return FLIGHT_REFRESH_PEAK;
}
