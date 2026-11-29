/**
 * Bil i stället (v3): när tåget är inställt säger Min resa hur lång tid det tar med bil till
 * tågets mål, och länkar till en vägbeskrivning. Rena funktioner, testade i test/carinstead.test.mjs.
 */
import { foldPlace } from './transferMatch.mjs';

/** Stationen i hållplatslistan med samma namn som tågets mål ("Malmö C"), helst den största. */
export function stationByName(list, name) {
  const want = foldPlace(name);
  if (!want || !Array.isArray(list)) return null;
  let best = null;
  for (const s of list) {
    if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
    if (foldPlace(s.name) !== want) continue;
    if (!best || (s.daily || 0) > (best.daily || 0)) best = s;
  }
  return best ? { lat: best.lat, lon: best.lon, name: best.name } : null;
}

/** Vägbeskrivning med bil i kartappen, utan konto och utan att vi betalar något. */
export function directionsLink(from, to) {
  const p = (x) => `${Math.round(x.lat * 1e5) / 1e5},${Math.round(x.lon * 1e5) / 1e5}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${p(from)}&destination=${p(to)}&travelmode=driving`;
}

/** "1 h 40 min" eller "35 min". */
export function durationText(min, lang = 'sv') {
  const m = Math.max(1, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}
