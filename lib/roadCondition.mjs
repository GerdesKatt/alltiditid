/**
 * Väglag på bilvägen till stationen, ur Trafikverkets öppna API (RoadCondition, CC0).
 * ConditionCode: 1 normalt, 2 besvärligt (risk för), 3 mycket besvärligt, 4 is- och snövägbana.
 * Bara 2–4 hämtas och visas: normalt väglag är inget att säga. Rena funktioner,
 * testade i test/roadcondition.test.mjs.
 */
import { boundsOf, distanceToLine, thinLine } from './roadEvents.mjs';
import { wktAnyLine } from './ferryRoad.mjs';

/** Hur nära rutten en vägsträcka ska ligga för att räknas, i meter. */
export const CONDITION_NEAR_M = 150;

const list = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map((x) => String(x).trim()).filter(Boolean);

/** RoadCondition-svar → [{ id, code, text, warnings, causes, road, place, line }] med kod 2–4. */
export function parseRoadConditions(items, nowMs = Date.now()) {
  const out = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || it.Deleted) continue;
    const code = Number(it.ConditionCode);
    if (!(code >= 2 && code <= 4)) continue;
    const end = Date.parse(it.EndTime || '');
    if (Number.isFinite(end) && end < nowMs) continue;
    const start = Date.parse(it.StartTime || '');
    if (Number.isFinite(start) && start > nowMs) continue;
    const line = thinLine(wktAnyLine(it.Geometry && it.Geometry.WGS84), 30);
    if (line.length < 1) continue;
    out.push({
      id: String(it.Id || it.ID || `${code}|${line[0].lat}|${line[0].lon}`),
      code,
      text: String(it.ConditionText || '').trim(),
      warnings: list(it.Warning),
      causes: list(it.Cause),
      road: String(it.RoadNumber || '').trim(),
      place: String(it.LocationText || '').trim().slice(0, 120),
      line,
    });
  }
  return out;
}

const inside = (p, b) => p.lat >= b.s && p.lat <= b.n && p.lon >= b.w && p.lon <= b.e;

/**
 * Det sämsta väglaget längs rutten, eller null när inget besvärligt väglag finns nära den.
 * Vid lika kod vinner sträckan med varning (halka före annat).
 */
export function conditionAlong(route, conditions, maxM = CONDITION_NEAR_M) {
  if (!Array.isArray(route) || route.length < 2) return null;
  const b = boundsOf(route, maxM);
  let best = null;
  for (const c of conditions || []) {
    if (!c.line.some((p) => inside(p, b) && distanceToLine(p, route) <= maxM)) continue;
    if (!best || c.code > best.code || (c.code === best.code && c.warnings.length > best.warnings.length)) best = c;
  }
  if (!best) return null;
  const { line, ...rest } = best;
  return rest;
}
