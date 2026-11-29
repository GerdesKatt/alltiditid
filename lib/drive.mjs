/**
 * Körtid för Hämta ("Åk senast 17:42"): Geoapify Routing, gratisplanen, utan live-trafik.
 * Platsen avrundas innan den skickas och sparas inte. Rena funktioner, testade i test/drive.test.mjs.
 */

/** Avrundning: start på cirka 100 m (tre decimaler), mål på cirka 10 m (stationen är fast). */
export function roundPoint(p, decimals) {
  const lat = Number(p && p.lat);
  const lon = Number(p && p.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const f = 10 ** decimals;
  return { lat: Math.round(lat * f) / f, lon: Math.round(lon * f) / f };
}

/** Geoapify-svaret → { minutes, km } eller null. */
export function parseRoute(data) {
  const props = data && Array.isArray(data.features) && data.features[0] && data.features[0].properties;
  const seconds = Number(props && props.time);
  const meters = Number(props && props.distance);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return { minutes: Math.max(1, Math.round(seconds / 60)), km: Number.isFinite(meters) ? Math.round(meters / 100) / 10 : null };
}

/** OSRM-svaret (FOSSGIS, OpenStreetMap) → { minutes, km } eller null. */
export function parseOsrmRoute(data) {
  const r = data && data.code === 'Ok' && Array.isArray(data.routes) ? data.routes[0] : null;
  const seconds = Number(r && r.duration);
  const meters = Number(r && r.distance);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return { minutes: Math.max(1, Math.round(seconds / 60)), km: Number.isFinite(meters) ? Math.round(meters / 100) / 10 : null };
}

/** Fågelvägen i km, för att stoppa orimliga sträckor innan någon kredit går åt. */
export function crowKm(a, b) {
  const R = 6371;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Längsta sträcka vi räknar på: längre än så hämtar ingen någon med en sms-länk. */
export const MAX_DRIVE_KM = 300;
