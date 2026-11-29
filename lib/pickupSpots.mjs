/**
 * Hämta vid flyget (v3): var bilen stannar vid flygplatsen och hur länge det brukar ta
 * innan resenären kommer ut. Ungefärliga punkter vid ankomsthallarna; rutten hittar vägen dit.
 * Rena funktioner, testade i test/pickupspots.test.mjs.
 */

/** Ankomsthallen vid Swedavias flygplatser (lat, lon). Oslo saknas: körtiden räknas bara i Sverige. */
export const AIRPORT_PICKUP = {
  ARN: { lat: 59.6498, lon: 17.9300 },
  GOT: { lat: 57.6688, lon: 12.2920 },
  BMA: { lat: 59.3544, lon: 17.9416 },
  MMX: { lat: 55.5363, lon: 13.3762 },
  LLA: { lat: 65.5438, lon: 22.1220 },
  UME: { lat: 63.7918, lon: 20.2828 },
  OSD: { lat: 63.1944, lon: 14.5003 },
  VBY: { lat: 57.6628, lon: 18.3462 },
  KRN: { lat: 67.8220, lon: 20.3368 },
  RNB: { lat: 56.2667, lon: 15.2650 },
};

/** Minuter från landning tills resenären brukar vara ute: inrikes kortare, utrikes med pass och bagage. */
export function exitMinutes(flight) {
  return flight && flight.domestic ? 15 : 25;
}

/** Länken till Hämta för ett ankommande flyg, eller null om flygplatsen inte går att köra till. */
export function flightPickupLink({ flightId, airport, scheduledAt }, origin = 'https://alltiditid.se') {
  const id = String(flightId || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{2,3}\d{1,5}[A-Z]?$/.test(id) || !AIRPORT_PICKUP[airport]) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(scheduledAt || ''))) return null;
  return `${origin}/hamta?flyg=${encodeURIComponent(id)}&till=${airport}&tid=${encodeURIComponent(String(scheduledAt).slice(0, 16))}`;
}

/** Läser en flyglänk: { flightId, airport, scheduledAt } eller null. */
export function readFlightLink(params) {
  const id = String(params.get('flyg') || '').replace(/\s+/g, '').toUpperCase();
  const airport = String(params.get('till') || '').toUpperCase();
  const at = String(params.get('tid') || '');
  if (!/^[A-Z0-9]{2,3}\d{1,5}[A-Z]?$/.test(id) || !AIRPORT_PICKUP[airport] || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at)) return null;
  return { flightId: id, airport, scheduledAt: at };
}
