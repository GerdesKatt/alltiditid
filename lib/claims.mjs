/**
 * Ersättning att söka: vad en sen eller inställd resa kan ge, när man senast ska söka och uppgifterna
 * bolagets formulär frågar efter. Reglerna för tåg och buss finns i lib/compensationRule.mjs.
 * Rena funktioner, testade i test/claims.test.mjs. Kraven sparas i webbläsaren (lib/claimStore.ts).
 *
 * Allt är "kan ha rätt till": bolaget avgör, och ingen ersättning ges t.ex. vid oväder som bolaget
 * inte kunnat undvika (lag 2015:953 15 a §, EU 2021/782 art. 19.10, EU 261/2004 art. 5.3).
 */
import { compensationShare, compensationThreshold } from './compensationRule.mjs';

/**
 * Sista dagen att söka: två månader efter resan. Lagen (2015:953) och bolagen (Västtrafik, X-trafik,
 * Tåg i Bergslagen, Östgötatrafiken, Vy) säger två månader, EU:s tågregler tre och Konsumentverket två för flyg. Vi visar alltid den
 * kortaste, så att ingen söker för sent. Kontrollerat 24 dec 2026.
 * @param {string} date 'YYYY-MM-DD'
 */
export function claimDeadline(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return '';
  // 31 december + två månader är sista februari, inte 3 mars.
  const lastDay = new Date(Date.UTC(+m[1], +m[2] + 2, 0)).getUTCDate();
  return new Date(Date.UTC(+m[1], +m[2] + 1, Math.min(+m[3], lastDay))).toISOString().slice(0, 10);
}

const MONTHS = {
  sv: ['jan', 'feb', 'mars', 'april', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
/** "24 feb" */
export function shortDate(date, lang = 'sv') {
  const [, m, d] = String(date || '').split('-').map(Number);
  return m && d ? `${d} ${MONTHS[lang === 'en' ? 'en' : 'sv'][m - 1]}` : '';
}

/** Hela dagar från `today` till sista ansökningsdagen. */
export function daysLeft(claim, today) {
  return Math.round((Date.parse(`${claim.deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

/**
 * Kravet för ett tåg, en buss eller annan kollektivtrafik, eller null när förseningen är för liten.
 * @param {{ id: string, date: string, what: string, from?: string, to: string, sched?: string, actual?: string,
 *   late?: number, cancelled?: boolean, estimated?: boolean, long?: boolean, reason?: string, company?: string, url: string }} trip
 */
export function transitClaim(trip) {
  const late = trip.cancelled ? 0 : Math.round(trip.late || 0);
  const share = compensationShare(late, Boolean(trip.long));
  if (!trip.cancelled && share === 0) return null;
  return {
    id: trip.id,
    kind: 'transit',
    date: trip.date,
    what: trip.what,
    from: trip.from || '',
    to: trip.to,
    sched: trip.sched || '',
    actual: trip.cancelled ? '' : trip.actual || '',
    late,
    cancelled: Boolean(trip.cancelled),
    // Inte framme än: förseningen är prognosen.
    estimated: Boolean(trip.estimated && !trip.cancelled),
    long: Boolean(trip.long),
    share,
    reason: trip.reason || '',
    company: trip.company || '',
    url: trip.url,
    deadline: claimDeadline(trip.date),
  };
}

const EARTH_KM = 6371;
/** Avstånd fågelvägen mellan två flygplatser [lat, lon, inom EU/EES/Schweiz]. */
export function airportKm(a, b) {
  if (!a || !b) return null;
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return Math.round(2 * EARTH_KM * Math.asin(Math.sqrt(h)));
}

/** Så sent (minuter) måste flyget vara framme för att ge ett fast belopp. */
export const FLIGHT_LATE_MIN = 180;

/**
 * Vad ett flyg från en flygplats inom EU/EES/Schweiz kan ge enligt förordning 261/2004, eller null när
 * den inte gäller. `euro` är 0 när avståndet är okänt. `care` är minuter till mat och dryck.
 * @param {number[] | undefined} from @param {number[] | undefined} to
 */
export function flightRights(from, to) {
  if (!from || !from[2]) return null;
  const km = airportKm(from, to);
  if (km === null) return { km: null, euro: 0, half: 0, care: 240 };
  if (km <= 1500) return { km, euro: 250, half: 0, care: 120 };
  if (km <= 3500 || to[2]) return { km, euro: 400, half: 0, care: 180 };
  // Över 350 mil ut ur EU: 600 euro, hälften när flyget är 3–4 timmar sent framme.
  return { km, euro: 600, half: 300, care: 240 };
}

/**
 * Kravet för ett flyg, eller null. `atArrival`: `late` är uppmätt vid landning. Annars är det avgången
 * som är sen, och beloppet gäller bara om flyget också kommer fram tre timmar sent.
 * @param {{ id: string, date: string, what: string, from: string, to: string, sched?: string, actual?: string, late?: number,
 *   cancelled?: boolean, estimated?: boolean, atArrival?: boolean, rights: ReturnType<typeof flightRights>, company?: string, url: string }} f
 */
export function flightClaim(f) {
  if (!f.rights) return null;
  const late = f.cancelled ? 0 : Math.round(f.late || 0);
  if (!f.cancelled && late < FLIGHT_LATE_MIN) return null;
  const halved = !f.cancelled && f.rights.half && late < 240;
  return {
    id: f.id,
    kind: 'flight',
    date: f.date,
    what: f.what,
    from: f.from,
    to: f.to,
    sched: f.sched || '',
    actual: f.cancelled ? '' : f.actual || '',
    late,
    cancelled: Boolean(f.cancelled),
    // Inte lyft än: förseningen är flygplatsens prognos.
    estimated: Boolean(f.estimated && !f.cancelled && !f.atArrival),
    atArrival: Boolean(f.atArrival),
    euro: halved ? f.rights.half : f.rights.euro,
    company: f.company || '',
    url: f.url,
    deadline: claimDeadline(f.date),
  };
}

/** "72 min" eller "3 tim 20 min". */
export function lateText(minutes, lang = 'sv') {
  if (minutes < 120) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} ${lang === 'en' ? 'h' : 'tim'}${m ? ` ${m} min` : ''}`;
}

/** Vad som hände, i en mening. */
export function claimHeadline(c, lang = 'sv') {
  const en = lang === 'en';
  if (c.cancelled) return en ? `Cancelled to ${c.to}` : `Inställt till ${c.to}`;
  const late = lateText(c.late, lang);
  if (c.kind === 'flight' && c.estimated) return en ? `Expected to leave ${late} late` : `Väntas gå ${late} sent`;
  if (c.kind === 'flight' && !c.atArrival) return en ? `Left ${late} late` : `Gick ${late} sent`;
  if (c.estimated) return en ? `Expected ${late} late to ${c.to}` : `Väntas bli ${late} sent till ${c.to}`;
  return en ? `${late} late to ${c.to}` : `${late} sent till ${c.to}`;
}

/** Vad man kan ha rätt till. Aldrig ett löfte. */
export function claimRight(c, lang = 'sv') {
  const en = lang === 'en';
  if (c.kind === 'flight') {
    const sum = c.euro ? `${c.euro} euro` : en ? '250–600 euro' : '250–600 euro';
    if (c.cancelled)
      return en
        ? `You choose between a new flight and your money back. You may also be entitled to ${sum} if you were told less than two weeks ahead.`
        : `Du väljer mellan ett nytt flyg och pengarna tillbaka. Du kan också ha rätt till ${sum} om du fick veta det mindre än två veckor före.`;
    if (c.atArrival) return en ? `You may be entitled to ${sum}.` : `Du kan ha rätt till ${sum}.`;
    return en ? `If you also arrive at least 3 hours late, you may be entitled to ${sum}.` : `Kommer du också fram minst 3 timmar sent kan du ha rätt till ${sum}.`;
  }
  if (c.cancelled) {
    const from = compensationThreshold(c.long);
    const share = c.long ? '25–50' : '50–100';
    return en
      ? `If you don't travel you can get your money back. If another departure gets you there at least ${from} min late, you may be entitled to ${share}% of the fare.`
      : `Reser du inte kan du få pengarna tillbaka. Kommer du fram minst ${from} min sent med en annan avgång kan du ha rätt till ${share} % av biljettpriset.`;
  }
  return en
    ? `You may be entitled to ${c.share}% of the fare, less with a season ticket.`
    : `Du kan ha rätt till ${c.share} % av biljettpriset, mindre med periodkort.`;
}

/** Vad som inte ger ersättning, så att ett nej inte kommer som en överraskning. */
export function claimCaveat(c, lang = 'sv') {
  const en = lang === 'en';
  if (c.kind === 'flight') return en ? 'Not for bad weather and other things the airline could not avoid.' : 'Gäller inte oväder och annat som flygbolaget inte kunnat undvika.';
  return en ? 'The operator decides.' : 'Bolaget avgör.';
}

/** Uppgifterna bolagens formulär frågar efter, att klistra in. */
export function claimFacts(c, lang = 'sv') {
  const en = lang === 'en';
  const row = (sv, eng, value) => (value ? `${en ? eng : sv}: ${value}` : '');
  const flight = c.kind === 'flight';
  // Flygets tider är avgången när landningen inte är känd.
  const dep = flight && !c.atArrival;
  return [
    row(flight ? 'Flyg' : 'Resa', flight ? 'Flight' : 'Trip', c.what),
    row('Datum', 'Date', c.date),
    row('Från', 'From', c.from),
    row('Till', 'To', c.to),
    row(dep ? 'Planerad avgång' : 'Planerad ankomst', dep ? 'Scheduled departure' : 'Scheduled arrival', c.sched),
    c.cancelled ? (en ? 'Cancelled' : 'Inställt') : row(
          dep ? (c.estimated ? 'Ny avgångstid' : 'Verklig avgång') : 'Verklig ankomst',
          dep ? (c.estimated ? 'New departure time' : 'Actual departure') : 'Actual arrival',
          c.actual
        ),
    c.cancelled ? '' : row('Försening', 'Delay', lateText(c.late, lang)),
    row('Orsak enligt trafikinformationen', 'Reason given', c.reason),
  ]
    .filter(Boolean)
    .join('\n');
}

const MAX_CLAIMS = 30;

/** Lägger till eller uppdaterar kravet. Ett som är sökt eller borttaget kommer aldrig tillbaka. */
export function keepClaim(list, claim) {
  const all = Array.isArray(list) ? list : [];
  const i = all.findIndex((c) => c.id === claim.id);
  if (i < 0) return [...all, claim].slice(-MAX_CLAIMS);
  if (all[i].done) return all;
  return all.map((c, k) => (k === i ? claim : c));
}

/** Kvar att söka i dag: inte klara och inte för sena, den som brådskar mest först. */
export function openClaims(list, today, skip = []) {
  return (Array.isArray(list) ? list : [])
    .filter((c) => c && c.id && c.url && !c.done && c.deadline >= today && !skip.includes(c.id))
    .sort((a, b) => (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0));
}

/** Klart eller inte aktuellt: bara id och datum blir kvar, så att det inte sparas igen. */
export function finishClaim(list, id) {
  return (Array.isArray(list) ? list : []).map((c) => (c.id === id ? { id: c.id, done: true, deadline: c.deadline } : c));
}

/** Tog tåget eller flyget igen förseningen? Då stryks kravet som bara byggde på prognosen eller avgången. */
export function dropEstimate(list, id) {
  return (Array.isArray(list) ? list : []).filter((c) => !(c.id === id && !c.done && (c.estimated || (c.kind === 'flight' && !c.atArrival && !c.cancelled))));
}

/** Gamla krav slängs när sista dagen har passerat. */
export function pruneClaims(list, today) {
  return (Array.isArray(list) ? list : []).filter((c) => c && typeof c.id === 'string' && typeof c.deadline === 'string' && c.deadline >= today);
}
