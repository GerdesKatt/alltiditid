/**
 * Bil i stället (v3): när tåget är inställt säger Min resa hur lång tid det tar med bil till
 * tågets mål, och länkar till en vägbeskrivning. Rena funktioner, testade i test/carinstead.test.mjs.
 */
import { foldPlace } from './transferMatch.mjs';

/** Stationen i hållplatslistan med samma namn som tågets mål ("Malmö C"), helst den största. */
export function stationByName(list, name) {
  const want = stationKey(name);
  if (!want || !Array.isArray(list)) return null;
  let best = null;
  let bestExact = false;
  for (const s of list) {
    if (!s || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
    if (stationKey(s.name) !== want) continue;
    // Exakt samma namn går före, sedan den största.
    const exact = foldPlace(s.name) === foldPlace(name);
    if (!best || (exact && !bestExact) || (exact === bestExact && (s.daily || 0) > (best.daily || 0))) {
      best = s;
      bestExact = exact;
    }
  }
  return best ? { lat: best.lat, lon: best.lon, name: best.name } : null;
}

/**
 * Samma station under olika namn: tavlan skriver "Malmö C", hållplatslistan "Malmö Centralstation"
 * och Trafikverket ibland "Malmö central". Alla blir "malmo c". "station" och "stn" faller bort.
 */
export function stationKey(name) {
  return foldPlace(name)
    .replace(/ (centralstationen|centralstation|centralen|central|c)$/, ' c')
    .replace(/ (station|stn)$/, '');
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
