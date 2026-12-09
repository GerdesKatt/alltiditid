/**
 * Tre saker i Trafikverkets TrainAnnouncement som appen inte läste förut (Nils 9 dec 2026):
 *
 * 1. TypeOfTraffic "Buss" eller "Taxi": turen körs inte med tåg. Ersättningsbussar läggs in
 *    som en egen annonsering med tågnumret, och såg ut som ett vanligt tåg på tavlan.
 * 2. OtherInformation "Påstigning ej tillåten" / "Endast avstigning" (och tvärtom): du får inte
 *    kliva på (eller av) här, fast tåget stannar.
 * 3. PlannedEstimatedTimeAtLocation: en planerad ny tid (banarbete, ändrad tidtabell) som gäller
 *    tills en riktig prognos finns. Utan den stod tåget som "i tid".
 *
 * Rena funktioner, testade i test/trainnotes.test.mjs.
 */
import { tvLocal } from './trains.mjs';

/** Fälten som behövs, för INCLUDE i frågorna till Trafikverket. */
export const NOTE_FIELDS = ['TypeOfTraffic', 'OtherInformation', 'PlannedEstimatedTimeAtLocation', 'PlannedEstimatedTimeAtLocationIsValid'];

function descriptions(list) {
  return (Array.isArray(list) ? list : list == null ? [] : [list])
    .map((d) => (d && typeof d === 'object' ? d.Description : d))
    .map((d) => String(d || '').trim())
    .filter(Boolean);
}

const NO_BOARDING_RE = /påstigning\s+(ej|inte)|(ej|ingen)\s+påstigning|endast\s+avstigning|bara\s+avstigning/i;
const NO_ALIGHTING_RE = /avstigning\s+(ej|inte)|(ej|ingen)\s+avstigning|endast\s+påstigning|bara\s+påstigning/i;

/**
 * @returns {{ bus: '' | 'buss' | 'taxi', noBoarding: boolean, noAlighting: boolean, planned: string, texts: string[] }}
 *   planned är 'YYYY-MM-DDTHH:MM' i svensk tid när en planerad ny tid gäller (och ingen prognos finns).
 *   texts är radtexterna i appens ord, viktigast först.
 */
export function announcementNotes(ann) {
  const out = { bus: '', noBoarding: false, noAlighting: false, planned: '', texts: [] };
  if (!ann || typeof ann !== 'object') return out;

  const types = descriptions(ann.TypeOfTraffic).join(' ');
  if (types && !/tåg/i.test(types)) {
    if (/taxi/i.test(types)) out.bus = 'taxi';
    else if (/buss/i.test(types)) out.bus = 'buss';
  }
  if (out.bus) out.texts.push(out.bus === 'taxi' ? 'Ersättningstaxi, inte tåg' : 'Ersättningsbuss, inte tåg');

  const other = descriptions(ann.OtherInformation);
  out.noBoarding = other.some((d) => NO_BOARDING_RE.test(d));
  out.noAlighting = other.some((d) => NO_ALIGHTING_RE.test(d));
  // Raden säger det som gäller åt det håll man tittar: påstigning på avgångar, avstigning på ankomster.
  if (out.noBoarding && ann.ActivityType !== 'Ankomst') out.texts.push('Påstigning ej tillåten');
  if (out.noAlighting && ann.ActivityType === 'Ankomst') out.texts.push('Avstigning ej tillåten');

  // Planerad tid gäller bara så länge Trafikverket säger det och ingen riktig prognos eller tid finns.
  const valid = ann.PlannedEstimatedTimeAtLocationIsValid === true || ann.PlannedEstimatedTimeAtLocationIsValid === 'true';
  if (valid && ann.PlannedEstimatedTimeAtLocation && !ann.EstimatedTimeAtLocation && !ann.TimeAtLocation && !ann.Canceled) {
    const planned = tvLocal(ann.PlannedEstimatedTimeAtLocation);
    const scheduled = tvLocal(ann.AdvertisedTimeAtLocation);
    if (planned && planned !== scheduled) {
      out.planned = planned;
      out.texts.push('Planerad ny tid');
    }
  }
  return out;
}

/** Den tid som gäller för en annonsering: faktisk, prognos, planerad ny tid eller tidtabell (ISO från Trafikverket). */
export function expectedIso(ann) {
  if (!ann) return '';
  if (ann.TimeAtLocation) return ann.TimeAtLocation;
  if (ann.EstimatedTimeAtLocation) return ann.EstimatedTimeAtLocation;
  const notes = announcementNotes(ann);
  return notes.planned ? ann.PlannedEstimatedTimeAtLocation : '';
}
