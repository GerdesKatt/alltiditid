/**
 * Vädervarningar från SMHI (impact-based warnings, opendata-download-warnings.smhi.se) på tavlan.
 * Bara gula, orange och röda varningar som gäller nu eller börjar inom sex timmar, och bara där
 * hållplatsen ligger inne i varningsområdet. Rena funktioner, testade i test/weatherwarnings.test.mjs.
 */

export const SMHI_WARNINGS = 'https://opendata-download-warnings.smhi.se/ibww/api/version/1/warning.json';
const LEVELS = { YELLOW: 1, ORANGE: 2, RED: 3 };
const SOON_MS = 6 * 60 * 60 * 1000;

/** Är punkten inne i en polygon (GeoJSON-ringar, [lon, lat])? */
function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi) inside = !inside;
  }
  return inside;
}

export function inGeometry(lat, lon, geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return false;
  const polys = geometry.type === 'MultiPolygon' ? geometry.coordinates : geometry.type === 'Polygon' ? [geometry.coordinates] : [];
  return polys.some((poly) => Array.isArray(poly) && poly.length && inRing(lon, lat, poly[0]) && !poly.slice(1).some((hole) => inRing(lon, lat, hole)));
}

/** SMHI:s lista → varningsområden som gäller snart: [{ id, level, text, textEn, geometry }]. */
export function activeWarnings(list, nowMs = Date.now()) {
  const out = [];
  for (const w of Array.isArray(list) ? list : []) {
    for (const a of Array.isArray(w?.warningAreas) ? w.warningAreas : []) {
      const level = LEVELS[String(a?.warningLevel?.code || '').toUpperCase()];
      if (!level) continue;
      const start = Date.parse(a.approximateStart || '');
      const end = Date.parse(a.approximateEnd || '');
      if (Number.isFinite(start) && start > nowMs + SOON_MS) continue;
      if (Number.isFinite(end) && end < nowMs) continue;
      const geometry = a.area?.geometry || a.area;
      if (!geometry?.coordinates) continue;
      const what = String(a.eventDescription?.sv || w.event?.sv || '').trim();
      const whatEn = String(a.eventDescription?.en || w.event?.en || '').trim();
      if (!what) continue;
      const levelSv = String(a.warningLevel?.sv || '').trim() || ['', 'Gul', 'Orange', 'Röd'][level];
      out.push({
        id: String(a.id || w.id),
        level,
        // Område och tider, för sidan Störningar.
        ...(String(a.areaName?.sv || a.areaName?.en || '').trim() ? { area: String(a.areaName?.sv || a.areaName?.en).trim() } : {}),
        ...(Number.isFinite(start) ? { start } : {}),
        ...(Number.isFinite(end) ? { end } : {}),
        text: `${levelSv} varning från SMHI: ${what.charAt(0).toLowerCase()}${what.slice(1)}. Räkna med att trafiken kan påverkas.`,
        textEn: `${String(a.warningLevel?.en || '').trim() || 'Weather'} warning from SMHI: ${whatEn.charAt(0).toLowerCase()}${whatEn.slice(1)}. Traffic may be affected.`,
        geometry,
      });
    }
  }
  return out;
}

/** Varningarna där hållplatsen ligger, allvarligast först, högst två. */
export function warningsAt(warnings, lat, lon, max = 2) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  return (warnings || [])
    .filter((w) => inGeometry(lat, lon, w.geometry))
    .sort((a, b) => b.level - a.level)
    .slice(0, max)
    .map(({ geometry, ...w }) => w);
}
