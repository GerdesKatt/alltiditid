/**
 * Hämta v2: händelser och kö på bilvägen till stationen, ur Trafikverkets öppna API (CC0).
 * - Situation (Deviation): olyckor, hinder, vägarbeten och restriktioner, mest statliga vägar.
 * - TravelTimeRoute: restid nu mot fritt flöde på utvalda sträckor i Stockholm, Göteborg och Skåne.
 * Hela landet hämtas en gång och cachas på servern, och matchas sedan mot rutten här.
 * Rena funktioner, testade i test/roadevents.test.mjs.
 */

/** Hur nära rutten en händelse ska ligga för att räknas, i meter. */
export const NEAR_ROUTE_M = 250;
/** Högst så många händelser på kortet (juryn: en till två). */
export const MAX_EVENTS = 2;

const KIND = {
  Olycka: 'accident',
  Hinder: 'obstacle',
  Vägarbete: 'roadwork',
  Restriktion: 'restriction',
  'Viktig trafikinformation': 'info',
  Färjor: 'ferry',
};
const KIND_RANK = { accident: 0, obstacle: 1, ferry: 2, restriction: 3, info: 4, roadwork: 5 };

/** "POINT (18.0583 59.3301)" → { lat, lon } */
export function wktPoint(wkt) {
  const m = /POINT\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i.exec(String(wkt || ''));
  if (!m) return null;
  const lon = Number(m[1]);
  const lat = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}

/** "LINESTRING (lon lat, lon lat, …)" → [{ lat, lon }, …] */
export function wktLine(wkt) {
  const m = /LINESTRING\s*\(([^)]*)\)/i.exec(String(wkt || ''));
  if (!m) return [];
  return m[1]
    .split(',')
    .map((pair) => pair.trim().split(/\s+/).map(Number))
    .filter(([lon, lat]) => Number.isFinite(lat) && Number.isFinite(lon))
    .map(([lon, lat]) => ({ lat, lon }));
}

function isActive(dev, nowMs) {
  const start = Date.parse(dev.StartTime || '');
  const end = Date.parse(dev.EndTime || '');
  if (Number.isFinite(start) && start > nowMs) return false;
  if (dev.ValidUntilFurtherNotice) return true;
  return !Number.isFinite(end) || end >= nowMs;
}

/**
 * Trafikverkets Situation-svar → händelser som påverkar bilisten nu.
 * Vägarbeten och restriktioner räknas bara vid stor påverkan eller avstängda körfält,
 * annars blir varje vägkant en varning.
 */
export function parseSituations(situations, nowMs) {
  const out = [];
  const seen = new Set();
  for (const sit of Array.isArray(situations) ? situations : []) {
    for (const dev of Array.isArray(sit && sit.Deviation) ? sit.Deviation : []) {
      const kind = KIND[String(dev.MessageType || '').trim()];
      if (!kind) continue;
      if (!isActive(dev, nowMs)) continue;
      const severity = Number(dev.SeverityCode) || 0;
      const lanes = Number(dev.NumberOfLanesRestricted) || 0;
      if ((kind === 'roadwork' || kind === 'restriction') && severity < 4 && lanes < 1) continue;
      const point = wktPoint(dev.Geometry && (dev.Geometry.Point ? dev.Geometry.Point.WGS84 : dev.Geometry.WGS84));
      const line = wktLine(dev.Geometry && dev.Geometry.Line && dev.Geometry.Line.WGS84);
      const at = point || line[0];
      if (!at) continue;
      const id = String(dev.Id || `${kind}|${at.lat}|${at.lon}`);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        kind,
        severity,
        severityText: String(dev.SeverityText || '').trim(),
        road: String(dev.RoadNumber || '').trim(),
        place: String(dev.LocationDescriptor || dev.Header || '').trim().slice(0, 140),
        lanes,
        lat: at.lat,
        lon: at.lon,
        ...(line.length > 1 ? { line } : {}),
      });
    }
  }
  return out;
}

/**
 * TravelTimeRoute → sträckor med restid nu och vid fritt flöde (sekunder).
 * Sträckor utan båda tiderna, eller med orimliga värden, hoppas över.
 */
export function parseTravelTimes(routes) {
  const out = [];
  for (const r of Array.isArray(routes) ? routes : []) {
    if (!r || r.Deleted) continue;
    let now = Number(r.TravelTime);
    let free = Number(r.FreeFlowTravelTime);
    // Sekunder väntas. Om sträckans längd ger en orimlig fart (över 200 km/h) är det minuter.
    const length = Number(r.Length);
    if (Number.isFinite(length) && length > 0 && free > 0 && length / free > 56) {
      now *= 60;
      free *= 60;
    }
    if (!Number.isFinite(now) || !Number.isFinite(free) || now <= 0 || free <= 0 || now > free * 10) continue;
    const line = wktLine(r.Geometry && r.Geometry.WGS84);
    if (line.length < 2) continue;
    out.push({ id: String(r.Id || r.Name || out.length), name: String(r.Name || ''), extraSec: Math.max(0, now - free), line });
  }
  return out;
}

const R = 6371000;
const rad = (x) => (x * Math.PI) / 180;

/** Lokalt platt koordinatsystem i meter runt en referenslatitud (räcker för några hundra km). */
function xy(p, lat0) {
  return { x: rad(p.lon) * R * Math.cos(rad(lat0)), y: rad(p.lat) * R };
}

/** Kortaste avståndet i meter från en punkt till en linje (lista med punkter). */
export function distanceToLine(p, line) {
  if (!line || line.length === 0) return Infinity;
  const lat0 = p.lat;
  const P = xy(p, lat0);
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const A = xy(line[i], lat0);
    if (i === line.length - 1) {
      best = Math.min(best, Math.hypot(P.x - A.x, P.y - A.y));
      break;
    }
    const B = xy(line[i + 1], lat0);
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(P.x - (A.x + t * dx), P.y - (A.y + t * dy)));
  }
  return best;
}

/** Ruttens ytterkanter plus en marginal, för att snabbt sortera bort det som ligger långt bort. */
export function boundsOf(line, padM = NEAR_ROUTE_M) {
  let s = Infinity;
  let n = -Infinity;
  let w = Infinity;
  let e = -Infinity;
  for (const p of line) {
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
    w = Math.min(w, p.lon);
    e = Math.max(e, p.lon);
  }
  const dLat = padM / 111_000;
  const dLon = padM / (111_000 * Math.cos(rad((s + n) / 2 || 0)));
  return { s: s - dLat, n: n + dLat, w: w - dLon, e: e + dLon };
}

const inside = (p, b) => p.lat >= b.s && p.lat <= b.n && p.lon >= b.w && p.lon <= b.e;

/** Glesa ut en lång rutt till högst `max` punkter (första och sista behålls). */
export function thinLine(line, max = 400) {
  if (!Array.isArray(line) || line.length <= max) return line || [];
  const step = (line.length - 1) / (max - 1);
  const out = [];
  for (let i = 0; i < max; i++) out.push(line[Math.round(i * step)]);
  return out;
}

/** Händelserna längs rutten, viktigast först: olyckor och hinder före vägarbeten, sedan påverkan. */
export function eventsAlong(route, events, maxM = NEAR_ROUTE_M) {
  if (!route || route.length < 2) return [];
  const b = boundsOf(route, maxM);
  const near = (events || []).filter((ev) => {
    const pts = ev.line && ev.line.length ? ev.line : [ev];
    return pts.some((p) => inside(p, b) && distanceToLine(p, route) <= maxM);
  });
  near.sort((a, c) => (KIND_RANK[a.kind] ?? 9) - (KIND_RANK[c.kind] ?? 9) || c.severity - a.severity);
  return near.slice(0, MAX_EVENTS).map(({ line, ...ev }) => ev);
}

/**
 * Kö på rutten: extra minuter på de mätta sträckor som rutten följer (båda ändarna och
 * mitten nära rutten). null när ingen mätt sträcka finns, så att appen kan säga "utan trafik".
 */
export function delayAlong(route, segments, maxM = NEAR_ROUTE_M) {
  if (!route || route.length < 2) return null;
  const b = boundsOf(route, maxM);
  let extra = 0;
  let matched = 0;
  for (const seg of segments || []) {
    const first = seg.line[0];
    const last = seg.line[seg.line.length - 1];
    const mid = seg.line[Math.floor(seg.line.length / 2)];
    if (!inside(first, b) || !inside(last, b)) continue;
    if ([first, mid, last].every((p) => distanceToLine(p, route) <= maxM)) {
      extra += seg.extraSec;
      matched += 1;
    }
  }
  if (!matched) return null;
  return { minutes: Math.round(extra / 60), segments: matched };
}

/** Geoapifys geometri (LineString eller MultiLineString, [lon, lat]) → [{ lat, lon }, …] */
export function routeLine(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [];
  const parts = geometry.type === 'MultiLineString' ? geometry.coordinates : [geometry.coordinates];
  const out = [];
  for (const part of parts) {
    for (const c of Array.isArray(part) ? part : []) {
      const lon = Number(c && c[0]);
      const lat = Number(c && c[1]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) out.push({ lat, lon });
    }
  }
  return out;
}
