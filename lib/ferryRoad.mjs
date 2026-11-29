/**
 * Vägfärjor (v3): kamerabild, vägväder och störningar vid ett färjeläge, ur Trafikverkets
 * öppna API (CC0). Färjeleden ger linjen över vattnet; kamera och väderstation väljs som de
 * närmaste den linjen. Rena funktioner, testade i test/ferryroad.test.mjs.
 */
import { distanceToLine, wktLine, wktPoint } from './roadEvents.mjs';

/** Kamera högst så här långt från leden, i meter. */
export const CAMERA_MAX_M = 2000;
/** Väderstation högst så här långt bort, i meter. */
export const WEATHER_MAX_M = 25000;
/** Störningar (Situation) högst så här långt från leden. */
export const FERRY_EVENT_M = 1500;

/** "MULTILINESTRING ((…), (…))" eller "LINESTRING (…)" → en lista punkter. */
export function wktAnyLine(wkt) {
  const text = String(wkt || '');
  const parts = text.match(/\(([^()]+)\)/g) || [];
  if (!/LINESTRING/i.test(text)) return [];
  return parts.flatMap((p) => wktLine(`LINESTRING ${p}`));
}

/** FerryRoute → [{ name, harbors: [id], line }], bara leder med linje. */
export function ferryRouteLines(routes) {
  const out = [];
  for (const r of Array.isArray(routes) ? routes : []) {
    if (!r || r.Deleted) continue;
    const line = wktAnyLine(r.Geometry && r.Geometry.WGS84);
    if (line.length < 2) continue;
    const list = Array.isArray(r.Harbor) ? r.Harbor : Array.isArray(r.Harbors) ? r.Harbors : [];
    const harbors = list.map((h) => (h && h.Id != null ? String(h.Id) : '')).filter(Boolean);
    if (!harbors.length) continue;
    out.push({ name: String(r.Name || r.Shortname || '').trim(), harbors, line });
  }
  return out;
}

/** Camera → [{ id, name, lat, lon, url, at }], bara aktiva med bild. */
export function parseCameras(cameras) {
  const out = [];
  for (const c of Array.isArray(cameras) ? cameras : []) {
    if (!c || c.Deleted || c.Active === false) continue;
    const at = wktPoint(c.Geometry && c.Geometry.WGS84);
    const url = String(c.PhotoUrl || '');
    if (!at || !/^https:\/\//.test(url)) continue;
    out.push({ id: String(c.Id || url), name: String(c.Name || '').trim(), lat: at.lat, lon: at.lon, url, at: String(c.PhotoTime || '') });
  }
  return out;
}

const num = (v) => {
  const n = typeof v === 'object' && v !== null ? Number(v.Value) : Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Väderstationer → [{ name, lat, lon, air, road, wind, at }]. Klarar både WeatherMeasurepoint
 * (Observation) och den äldre WeatherStation (Measurement).
 */
export function parseWeather(points) {
  const out = [];
  for (const w of Array.isArray(points) ? points : []) {
    if (!w || w.Deleted) continue;
    const at = wktPoint(w.Geometry && w.Geometry.WGS84);
    if (!at) continue;
    const o = w.Observation || null;
    const m = w.Measurement || null;
    let air = null;
    let road = null;
    let wind = null;
    let time = '';
    if (o) {
      air = num(o.Air && o.Air.Temperature);
      road = num(o.Surface && o.Surface.Temperature);
      const winds = Array.isArray(o.Wind) ? o.Wind : o.Wind ? [o.Wind] : [];
      wind = winds.length ? num(winds[0].Speed) : null;
      time = String(o.Sample || o.ModifiedTime || '');
    } else if (m) {
      air = num(m.Air && m.Air.Temp);
      road = num(m.Road && m.Road.Temp);
      wind = num(m.Wind && m.Wind.Force);
      time = String(m.MeasureTime || '');
    }
    if (air === null && road === null && wind === null) continue;
    out.push({ name: String(w.Name || '').trim(), lat: at.lat, lon: at.lon, air, road, wind, at: time });
  }
  return out;
}

/** Det närmaste (kamera eller station) till leden, inom maxM, annars null. */
export function nearestTo(line, items, maxM) {
  let best = null;
  let bestD = Infinity;
  for (const it of items || []) {
    const d = distanceToLine(it, line);
    if (d < bestD) {
      bestD = d;
      best = it;
    }
  }
  return best && bestD <= maxM ? best : null;
}

/** Leden som går från ett färjeläge, eller null. */
export function routeForHarbor(routes, harborId) {
  return (routes || []).find((r) => r.harbors.includes(String(harborId))) || null;
}
