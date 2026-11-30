/**
 * Trängsel ombord ur GTFS Realtime (VehiclePosition.occupancy_status), för de län som skickar det.
 * 0 EMPTY, 1 MANY_SEATS_AVAILABLE, 2 FEW_SEATS_AVAILABLE, 3 STANDING_ROOM_ONLY,
 * 4 CRUSHED_STANDING_ROOM_ONLY, 5 FULL, 6 NOT_ACCEPTING_PASSENGERS, 7 NO_DATA, 8 NOT_BOARDABLE.
 * Appen visar tre lägen: 'seats' (gott om plats), 'few' (få platser), 'full' (ståplats eller fullt).
 */

/** occupancy_status → appens läge, eller '' när det inte säger något. */
export function occupancyLevel(status) {
  const s = Number(status);
  if (s === 0 || s === 1) return 'seats';
  if (s === 2) return 'few';
  if (s >= 3 && s <= 6) return 'full';
  return '';
}

const TEXT = {
  seats: ['Gott om plats', 'Plenty of seats'],
  few: ['Få lediga platser', 'Few seats left'],
  full: ['Mest ståplats', 'Mostly standing'],
};

/** Läget som text på valt språk. */
export function occupancyText(level, lang = 'sv') {
  const t = TEXT[level];
  return t ? t[lang === 'en' ? 1 : 0] : '';
}
