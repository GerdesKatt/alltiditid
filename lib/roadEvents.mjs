/**
 * Hämta v2: händelser och kö på bilvägen till stationen, ur Trafikverkets öppna API (CC0).
 * - Situation (Deviation): olyckor, hinder, vägarbeten och restriktioner, mest statliga vägar.
 * - TrafficFlow: uppmätt fart vid Trafikverkets detektorer (mest motorvägar runt Stockholm, Göteborg och Skåne).
 *   Ersätter TravelTimeRoute (DATEX II traveltime), som slutar uppdateras 2027-02-01.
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

/** Hur nära rutten en detektor ska stå för att räknas, i meter. Smalt, så att parallella gator inte tas med. */
export const FLOW_NEAR_M = 60;
/** Fart som räknas som fritt flöde på de mätta vägarna (stadsmotorvägar, 70–100 km/h). */
export const FREE_KMH = 80;
/** Under den här farten räknas det som kö. Lite långsamt är inte kö. */
export const SLOW_KMH = 60;
/** En detektor får stå för högst så här lång väg (halva vägen till grannen åt vardera hållet). */
export const MAX_COVER_M = 1000;
/** Äldre mätningar än så räknas inte. */
export const FLOW_MAX_AGE_MS = 15 * 60_000;

const SIDE_DEG = {
  northBound: 0,
  northEastBound: 45,
  eastBound: 90,
  southEastBound: 135,
  southBound: 180,
  southWestBound: 225,
  westBound: 270,
  northWestBound: 315,
};
const ROAD_VEHICLES = new Set(['', 'anyVehicle', 'car', 'carOrLightVehicle', 'van', 'lorry', 'bus', 'articulatedVehicle', 'other']);

/**
 * TrafficFlow (en rad per körfält och detektor) → en mätpunkt per plats och riktning med
 * flödesviktad medelfart i km/h. kmh är null när inga bilar passerat, då räknas det som fritt.
 */
export function parseTrafficFlow(rows, nowMs) {
  const sites = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || r.Deleted) continue;
    if (!ROAD_VEHICLES.has(String(r.VehicleType || '').trim())) continue;
    const at = wktPoint(r.Geometry && r.Geometry.WGS84);
    if (!at) continue;
    const t = Date.parse(r.MeasurementTime || '');
    if (Number.isFinite(t) && Number.isFinite(nowMs) && nowMs - t > FLOW_MAX_AGE_MS) continue;
    const side = String(r.MeasurementSide || '').trim();
    const key = `${at.lat.toFixed(4)},${at.lon.toFixed(4)}|${side}`;
    let site = sites.get(key);
    if (!site) {
      site = { id: String(r.SiteId ?? key), lat: at.lat, lon: at.lon, side, flow: 0, sum: 0 };
      sites.set(key, site);
    }
    const flow = Number(r.VehicleFlowRate);
    const speed = Number(r.AverageVehicleSpeed);
    if (Number.isFinite(flow) && flow > 0 && Number.isFinite(speed) && speed > 0 && speed < 200) {
      site.flow += flow;
      site.sum += flow * speed;
    }
  }
  return [...sites.values()].map(({ flow, sum, ...s }) => ({ ...s, kmh: flow > 0 ? Math.round((sum / flow) * 10) / 10 : null }));
}

/** Närmaste punkt på linjen: avstånd, sträcka från start och färdriktning där (grader, 0 = norr). */
export function projectOnLine(p, line) {
  const lat0 = p.lat;
  const P = xy(p, lat0);
  let best = { dist: Infinity, along: 0, bearing: 0 };
  let walked = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const A = xy(line[i], lat0);
    const B = xy(line[i + 1], lat0);
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len2 = dx * dx + dy * dy;
    const len = Math.sqrt(len2);
    const t = len2 ? Math.max(0, Math.min(1, ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2)) : 0;
    const dist = Math.hypot(P.x - (A.x + t * dx), P.y - (A.y + t * dy));
    if (dist < best.dist && len > 0) {
      best = { dist, along: walked + t * len, bearing: ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360 };
    }
    walked += len;
  }
  return best;
}

const angleDiff = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/**
 * Kö på rutten ur detektorernas fart. Varje detektor nära rutten, i rutten färdriktning,
 * står för vägen halvvägs till grannarna (högst MAX_COVER_M). Under SLOW_KMH räknas
 * tiden mot fritt flöde (FREE_KMH) som extra. null när ingen detektor finns på rutten,
 * så att appen kan säga "utan trafik".
 */
export function flowDelayAlong(route, sites, maxM = FLOW_NEAR_M) {
  if (!route || route.length < 2) return null;
  const b = boundsOf(route, maxM);
  const hits = [];
  for (const s of sites || []) {
    if (!inside(s, b)) continue;
    const pr = projectOnLine(s, route);
    if (pr.dist > maxM) continue;
    const dir = SIDE_DEG[s.side];
    if (dir !== undefined && angleDiff(dir, pr.bearing) > 67.5) continue;
    hits.push({ ...s, along: pr.along });
  }
  if (!hits.length) return null;
  hits.sort((a, c) => a.along - c.along);
  const half = MAX_COVER_M / 2;
  let extra = 0;
  hits.forEach((h, i) => {
    if (h.kmh === null || h.kmh >= SLOW_KMH) return;
    const back = i > 0 ? Math.min(half, (h.along - hits[i - 1].along) / 2) : half;
    const ahead = i < hits.length - 1 ? Math.min(half, (hits[i + 1].along - h.along) / 2) : half;
    const cover = back + ahead;
    const kmh = Math.max(5, h.kmh);
    extra += cover * (3.6 / kmh - 3.6 / FREE_KMH);
  });
  return { minutes: Math.round(extra / 60), segments: hits.length };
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
