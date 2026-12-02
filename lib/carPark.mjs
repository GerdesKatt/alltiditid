/**
 * Pendlarparkeringar och laddplatser nära stationen, för den som tar bilen dit.
 * Källa: OpenStreetMap via Overpass (ODbL, "© OpenStreetMap-bidragsgivare"), ingen nyckel.
 * Med NOBIL_KEY (Enova, CC BY 4.0) ersätts laddplatserna av NOBIL:s register med antal uttag.
 * Rena funktioner, testade i test/carpark.test.mjs.
 */
import { metersBetween } from './gtfsrt.mjs';

export const OVERPASS = 'https://overpass-api.de/api/interpreter';
export const NOBIL_SEARCH = 'https://nobil.no/api/server/search.php';
/** Hur långt från stationen en parkering räknas, i meter. */
export const PARK_RADIUS_M = 800;

/** Overpass-frågan: pendlarparkeringar och laddstationer inom radien. */
export function overpassQuery(lat, lon, radius = PARK_RADIUS_M) {
  const around = `(around:${radius},${lat},${lon})`;
  return `[out:json][timeout:10];(nwr["amenity"="parking"]["park_ride"~"^(yes|train|bus|tram|subway)$"]${around};nwr["amenity"="charging_station"]${around};);out center tags 60;`;
}

const pointOf = (el) => {
  const lat = Number(el.lat ?? el.center?.lat);
  const lon = Number(el.lon ?? el.center?.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
};

/** Overpass-svaret → { parking, chargers }, närmast först, högst två av varje. */
export function parseOverpass(data, lat, lon) {
  const parking = [];
  const chargers = [];
  for (const el of Array.isArray(data?.elements) ? data.elements : []) {
    const p = pointOf(el);
    if (!p) continue;
    const tags = el.tags || {};
    const meters = Math.round(metersBetween(lat, lon, p.lat, p.lon) / 10) * 10;
    if (tags.amenity === 'parking') {
      const spaces = Number(tags.capacity);
      parking.push({
        name: String(tags.name || '').trim(),
        meters,
        ...(Number.isFinite(spaces) && spaces > 0 ? { spaces } : {}),
        ...(tags.fee === 'no' ? { free: true } : tags.fee === 'yes' ? { free: false } : {}),
      });
    } else if (tags.amenity === 'charging_station') {
      const points = Number(tags.capacity);
      chargers.push({ name: String(tags.name || tags.operator || tags.network || '').trim(), meters, ...(Number.isFinite(points) && points > 0 ? { points } : {}) });
    }
  }
  const near = (a, b) => a.meters - b.meters;
  return { parking: parking.sort(near).slice(0, 2), chargers: chargers.sort(near).slice(0, 2) };
}

/**
 * NOBIL:s svar (type=near) → laddplatser i samma form, närmast först.
 * Available_charging_points i sökningen är antalet publika uttag, inte lediga just nu:
 * status i realtid finns bara i Enovas separata ström (WebSocket), så vi visar inte "lediga".
 */
export function parseNobil(data, lat, lon) {
  const out = [];
  for (const cs of Array.isArray(data?.chargerstations) ? data.chargerstations : []) {
    const m = cs?.csmd || {};
    const pos = /\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(String(m.Position || ''));
    if (!pos) continue;
    const meters = Math.round(metersBetween(lat, lon, Number(pos[1]), Number(pos[2])) / 10) * 10;
    const points = Number(m.Number_charging_points);
    out.push({
      name: String(m.name || '').trim(),
      meters,
      ...(Number.isFinite(points) && points > 0 ? { points } : {}),
    });
  }
  return out.sort((a, b) => a.meters - b.meters).slice(0, 2);
}
