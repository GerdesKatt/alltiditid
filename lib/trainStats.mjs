/**
 * Hur sen varje tågavgång brukar vara (Nils 24 dec 2026): inte ett snitt per linje, utan
 * fördelningen för samma tågnummer på samma station dag efter dag. Då syns skillnaden mellan
 * "nästan alltid 6 min sen" (går att planera för) och "oftast i tid men ibland en timme sen" (högrisk).
 *
 * Avgångar och ankomster räknas var för sig: tavlan säger hur sent tåget går härifrån, Min resa hur
 * sent det är framme där man kliver av.
 *
 * Källan är Trafikverkets TrainAnnouncement med verklig tid (TimeAtLocation). Den hämtas en timme i
 * taget för hela landet (action=tagstatistik) och sparas i D1 som en rad per station, riktning, timme
 * och dag. Rena funktioner, testade i test/trainstats.test.mjs.
 */

/** Så många dagar bakåt räknas. */
export const STATS_DAYS = 60;
/** Hämtningen tar igen missade timmar så här långt bakåt (Trafikverket sparar bara några dagar). */
export const BACKFILL_DAYS = 4;
/** En timme hämtas först när den är så här gammal, så att även mycket sena tåg har hunnit gå. */
export const SETTLE_HOURS = 6;

/** Sen: samma gräns som larmfärgen på tavlan. */
export const LATE_MIN = 3;
/** Väldigt sen. */
export const VERY_LATE_MIN = 15;
/** Så många avgångar innan raden på tavlan får säga något, respektive den utfällda raden. */
export const MIN_FOR_LABEL = 10;
export const MIN_FOR_DETAILS = 5;
/** Högrisk: minst så stor andel (och minst två gånger) väldigt sen eller inställd. */
export const RISK_SHARE = 0.15;
/** Undre gränser (minuter) för staplarna: i tid, 3–5, 6–14, 15–29, 30+. */
export const BUCKETS = [0, 3, 6, 15, 30];

const HOUR_MS = 3_600_000;

/**
 * Det som är klart men inte hämtat, äldst först (det försvinner först): 'YYYY-MM-DDTHH|D' för en
 * UTC-timmes avgångar och '…|A' för dess ankomster.
 */
export function missingHours(done, now = Date.now()) {
  const have = new Set(done || []);
  const last = Math.floor(now / HOUR_MS) - SETTLE_HOURS - 1;
  const out = [];
  for (let h = last - BACKFILL_DAYS * 24 + 1; h <= last; h++) {
    const hour = new Date(h * HOUR_MS).toISOString().slice(0, 13);
    for (const key of [`${hour}|D`, `${hour}|A`]) if (!have.has(key)) out.push(key);
  }
  return out;
}

/**
 * En timmes annonseringar → rader [station, timme, dag, tåg]. `tåg` är 'nummer minut försening',
 * skilda med semikolon; försening 'x' betyder inställd. `toLocal` ger svensk tid och används bara
 * när Trafikverkets tid saknar svensk tidszon, eftersom den är för dyr att köra på tusentals rader.
 */
export function hourRows(announcements, toLocal) {
  const groups = new Map();
  for (const a of announcements || []) {
    const ident = String(a.AdvertisedTrainIdent || '').trim();
    const station = String(a.LocationSignature || '').trim();
    const planned = String(a.AdvertisedTimeAtLocation || '');
    if (!/^\w{1,8}$/.test(ident) || !station || !planned || a.Deleted === true) continue;
    let value;
    if (a.TimeAtLocation) {
      const delay = Math.round((Date.parse(a.TimeAtLocation) - Date.parse(planned)) / 60_000);
      // Orimliga tider (fel dygn) räknas inte.
      if (!(delay > -60 && delay < 1440)) continue;
      value = delay;
    } else if (a.Canceled === true) {
      value = 'x';
    } else {
      // Varken avgångstid eller inställd: vi vet inte.
      continue;
    }
    const local = /\+0[12]:00$/.test(planned) ? planned.slice(0, 16) : toLocal(planned);
    if (!local) continue;
    const key = `${station}|${local.slice(0, 13)}`;
    if (!groups.has(key)) groups.set(key, new Map());
    const trains = groups.get(key);
    // Två annonseringar för samma tåg: det som faktiskt gick gäller före det inställda.
    const prev = trains.get(ident);
    if (prev && prev.value !== 'x') continue;
    trains.set(ident, { minute: local.slice(14, 16), value });
  }
  return [...groups].map(([key, trains]) => {
    const [station, at] = key.split('|');
    const text = [...trains].map(([ident, t]) => `${ident} ${t.minute} ${t.value}`).join(';');
    return [station, at.slice(11, 13), at.slice(0, 10), text];
  });
}

/** Värdet under vilket andelen q av listan ligger (närmaste rang). Listan ska vara sorterad. */
function quantile(sorted, q) {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

/**
 * Raderna för en station → { '<timme>|<tåg>': statistik }.
 *   n körda, x inställda, late minst 3 min sena, big minst 15 min sena, mid/lo/hi median och
 *   kvartiler i minuter, lateLo/lateHi mittenhalvan av de sena, max värst, bars antal per BUCKETS, since första dagen,
 *   at senaste ordinarie minut
 */
export function summarizeTrains(rows) {
  const trains = new Map();
  for (const r of [...(rows || [])].sort((a, b) => (a.day < b.day ? -1 : 1))) {
    for (const part of String(r.trains || '').split(';')) {
      const [ident, minute, value] = part.split(' ');
      if (!value) continue;
      const key = `${r.hour}|${ident}`;
      if (!trains.has(key)) trains.set(key, { delays: [], x: 0, since: r.day, at: 0 });
      const t = trains.get(key);
      t.at = Number(minute);
      if (value === 'x') t.x++;
      else t.delays.push(Math.max(0, Number(value) || 0));
    }
  }
  const out = {};
  for (const [key, t] of trains) {
    if (t.delays.length + t.x < MIN_FOR_DETAILS) continue;
    const d = t.delays.sort((a, b) => a - b);
    const lateOnes = d.filter((v) => v >= LATE_MIN);
    out[key] = {
      n: d.length,
      x: t.x,
      late: lateOnes.length,
      big: d.filter((v) => v >= VERY_LATE_MIN).length,
      mid: d.length ? quantile(d, 0.5) : 0,
      lo: d.length ? quantile(d, 0.25) : 0,
      hi: d.length ? quantile(d, 0.75) : 0,
      lateLo: lateOnes.length ? quantile(lateOnes, 0.25) : 0,
      lateHi: lateOnes.length ? quantile(lateOnes, 0.75) : 0,
      max: d.length ? d[d.length - 1] : 0,
      bars: BUCKETS.map((from, i) => d.filter((v) => v >= from && v < (BUCKETS[i + 1] ?? Infinity)).length),
      since: t.since,
      at: t.at,
    };
  }
  return out;
}

/** Statistiken för en rad på tavlan, eller null. Tiden ska stämma på tio minuter när. */
export function statsFor(stats, numbers, scheduledLocal) {
  const hour = String(scheduledLocal || '').slice(11, 13);
  const minute = Number(String(scheduledLocal || '').slice(14, 16));
  for (const n of numbers || []) {
    const hit = stats && stats[`${hour}|${String(n || '').trim()}`];
    if (hit && Math.abs(hit.at - minute) <= 10) {
      const { at, ...rest } = hit;
      return rest;
    }
  }
  return null;
}

/**
 * Vad för slags avgång det är:
 *   few     för få mätningar för ett omdöme
 *   risky   ofta väldigt sen eller inställd
 *   steady  nästan alltid ungefär lika sen
 *   often   sen minst 4 gånger av 10
 *   ontime  sen högst 1 gång av 10
 *   some    däremellan
 */
export function trainKind(s) {
  const total = s.n + s.x;
  if (total < MIN_FOR_LABEL) return 'few';
  const often = (k, of) => k >= 2 && k / of >= RISK_SHARE;
  if (often(s.big + s.x, total)) return 'risky';
  if (s.n && s.lo >= LATE_MIN && s.hi - s.lo <= 4) return 'steady';
  if (s.late / s.n >= 0.4) return 'often';
  if (s.late / s.n <= 0.1) return 'ontime';
  return 'some';
}

const span = (a, b) => (a === b ? `${a}` : `${a}–${b}`);

/** Rubriken: omdömet i en mening. `what` är 'dep' (går sent härifrån) eller 'arr' (är sent framme). */
export function trainHeadline(s, lang = 'sv', what = 'dep') {
  const en = lang === 'en';
  const arr = what === 'arr';
  const total = s.n + s.x;
  const of = (k, n) => (en ? `${k} of ${n} times` : `${k} av ${n} gånger`);
  switch (trainKind(s)) {
    case 'risky': {
      // Säg det som gör den riskabel: förseningarna, de inställda eller båda ihop.
      const late = en
        ? `${arr ? 'arrives' : 'leaves'} ${VERY_LATE_MIN}+ min late`
        : arr
        ? `minst ${VERY_LATE_MIN} min sent framme`
        : `går minst ${VERY_LATE_MIN} min sent`;
      const cancelled = en ? 'cancelled' : 'inställt';
      const bad = !s.x ? late : !s.big ? cancelled : `${late} ${en ? 'or is' : arr ? 'eller' : 'eller är'} ${cancelled}`;
      return `${en ? 'High risk' : 'Högrisk'}: ${bad} ${of(s.big + s.x, total)}`;
    }
    case 'steady':
      if (en) return `Almost always ${arr ? 'arrives' : 'leaves'} about ${s.mid} min late`;
      return arr ? `Nästan alltid cirka ${s.mid} min sent framme` : `Går nästan alltid cirka ${s.mid} min sent`;
    case 'often':
      return `${en ? `Often ${arr ? 'arrives' : 'leaves'} late` : arr ? 'Ofta sent framme' : 'Går ofta sent'}: ${of(s.late, s.n)}`;
    case 'ontime':
      return `${en ? `Usually ${arr ? 'arrives' : 'leaves'} on time` : arr ? 'Brukar vara framme i tid' : 'Brukar gå i tid'}: ${of(s.n - s.late, s.n)}`;
    case 'some':
      return `${en ? `Sometimes ${arr ? 'arrives' : 'leaves'} late` : arr ? 'Ibland sent framme' : 'Går ibland sent'}: ${of(s.late, s.n)}`;
    default:
      if (!s.n) return `${en ? 'Cancelled' : 'Har varit inställt'} ${of(s.x, total)}`;
      return `${en ? `Has ${arr ? 'arrived' : 'left'} late` : arr ? 'Har varit sent framme' : 'Har gått sent'} ${of(s.late, s.n)}`;
  }
}

/** Raden under: hur sent det brukar vara när det är sent, det värsta och inställda. */
export function trainDetails(s, lang = 'sv') {
  const en = lang === 'en';
  const out = [];
  if (s.late > 0) {
    const how = span(s.lateLo, s.lateHi);
    // Högriskrubriken säger inte hur ofta tåget är sent över huvud taget.
    if (trainKind(s) === 'risky') {
      out.push(en ? `Late ${s.late} of ${s.n} times, mostly ${how} min.` : `Sent ${s.late} av ${s.n} gånger, oftast ${how} min.`);
    } else if (trainKind(s) !== 'steady') {
      out.push(en ? `When late, mostly ${how} min.` : `När det är sent är det oftast ${how} min.`);
    }
    // Det värsta sägs bara när det sticker ut.
    if (s.max >= s.lateHi + 5) out.push(en ? `Worst: ${s.max} min.` : `Som värst ${s.max} min.`);
  }
  if (s.x > 0) out.push(en ? `Cancelled ${s.x} ${s.x === 1 ? 'time' : 'times'}.` : `Inställt ${s.x} ${s.x === 1 ? 'gång' : 'gånger'}.`);
  return out.join(' ');
}

/** Den korta raden på tavlan: bara för det som är värt att veta innan man går hemifrån. */
export function trainRowNote(s, lang = 'sv') {
  const kind = trainKind(s);
  return kind === 'risky' || kind === 'steady' || kind === 'often' ? trainHeadline(s, lang, 'dep') : '';
}

/**
 * Har tåget en egen sida (/tag/535, lib/trainPage.mjs)? Lokala pendeltåg går tätt och söks på linje,
 * inte på tågnummer.
 */
export function hasOwnPage(product) {
  return !/pendeltåg/i.test(String(product || ''));
}
