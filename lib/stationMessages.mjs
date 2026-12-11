/**
 * Stationsskärmarnas meddelanden från Trafikverket (TrainStationMessage, CC0): hiss ur funktion,
 * avstängt spår, "Ersättningsbussar avgår från läge X". Det enda gratis stället för hiss- och
 * perronginfo på järnvägsstationer (backendpanelen runda 2, 9 dec 2026). Hela landet hämtas en
 * gång och cachas; tavlan visar det som gäller dess station. Rena funktioner, test i
 * test/backendpanel3.test.mjs.
 */

/** Fälten som behövs. */
export const STATION_MESSAGE_INCLUDE = [
  'Id',
  'LocationCode',
  'FreeText',
  'Status',
  'MediaType',
  'StartDateTime',
  'EndDateTime',
  'ActiveDays',
  'Deleted',
  'PlatformSignAttributes.TrackList',
  'PublicAnnouncementAttributes.EnglishText',
];

/** Högst så många stationsmeddelanden på en tavla. */
export const MAX_STATION_NOTICES = 2;

// Bara det som ändrar resan: hiss, rulltrappa, spår, ersättningstrafik, avstängt. Inte "Välkommen".
const RELEVANT_RE = /hiss|rulltrapp|spår|ersättning|avstängd|stängd|inställd|ur funktion|ej i drift|plattform|perrong|buss|byggarbete|ombyggnad|gångbro|tillgänglig|läge\s+[A-Z]\b/i;

const DAYS = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];

/** Gäller ActiveDays ("mån,tis" eller "Måndag, Tisdag") i dag? Utan dagar: alla dagar. */
function activeToday(days, now) {
  const list = (Array.isArray(days) ? days.join(',') : String(days || '')).toLowerCase();
  if (!list.trim()) return true;
  const wd = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', weekday: 'short' }).format(new Date(now)).toLowerCase().slice(0, 3);
  return DAYS.some((d) => d === wd && list.includes(d));
}

/**
 * TrainStationMessage → [{ id, signature, text, tracks }] som gäller nu och rör resan.
 * @param {any[]} items
 */
export function parseStationMessages(items, now = Date.now()) {
  const out = [];
  const seen = new Set();
  for (const m of Array.isArray(items) ? items : []) {
    if (!m || m.Deleted === true) continue;
    const signature = String(m.LocationCode || '').trim();
    const text = String(m.FreeText || '').replace(/\s+/g, ' ').trim();
    if (!signature || !text || !RELEVANT_RE.test(text)) continue;
    const start = Date.parse(m.StartDateTime || '');
    const end = Date.parse(m.EndDateTime || '');
    if (Number.isFinite(start) && start > now) continue;
    if (Number.isFinite(end) && end < now) continue;
    if (!activeToday(m.ActiveDays, now)) continue;
    const key = `${signature}|${text.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const tracks = String(m.PlatformSignAttributes?.TrackList || '').split(/[,\s]+/).filter(Boolean);
    out.push({ id: String(m.Id || key), signature, text: text.length > 220 ? `${text.slice(0, 217).replace(/\s+\S*$/, '')}…` : text, ...(tracks.length ? { tracks } : {}) });
  }
  return out;
}

/** Meddelandena för en station (signatur), högst MAX_STATION_NOTICES. */
export function noticesForStation(messages, signature) {
  if (!signature) return [];
  return (messages || []).filter((m) => m.signature === signature).slice(0, MAX_STATION_NOTICES);
}
