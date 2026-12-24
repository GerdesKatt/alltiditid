/**
 * Sparade resor med buss, T-bana, spårvagn och pendel följs live (Nils 8 dec 2026: "Bygg båda").
 * Varje del i resan har hållplatsens id från ResRobot. Servern letar upp turen på tavlan
 * (action=findtrip), appen hämtar turens hela resa (action=trip) och läser den som ett tåg:
 * har gått, har kommit, inställd, ny tid. Rena funktioner, testas i test/ridelive.test.mjs.
 */
import { routeKm } from './compensationRule.mjs';
import { trainLive } from './trainLive.mjs';

/** Linjens nummer ur "Buss 144", "Tunnelbana 14", "Pendeltåg 41" → "144", "14", "41". */
export function lineNumber(line) {
  const m = /([0-9]+[A-Za-zÅÄÖåäö]?|[A-ZÅÄÖ]{1,3}[0-9]*)\s*$/.exec(String(line || '').trim());
  return m ? m[1].toUpperCase() : '';
}

/**
 * Turen på tavlan som stämmer med delen i resan: samma linje och samma ordinarie avgång.
 * @param {{ line?: string, _designation?: string, _scheduledLocal?: string, tripId?: string, tripDate?: string }[]} departures
 * @param {string} at 'YYYY-MM-DDTHH:MM' ordinarie avgång
 * @param {string} line linjen, t.ex. "144" eller "Buss 144"
 */
export function pickRideTrip(departures, at, line) {
  const want = lineNumber(line);
  if (!want || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(at || ''))) return null;
  const hit = (departures || []).find(
    (d) =>
      d &&
      d.tripId &&
      String(d._scheduledLocal || '').slice(0, 16) === at &&
      (String(d._designation || '').toUpperCase() === want || lineNumber(d.line) === want)
  );
  return hit ? { id: String(hit.tripId), date: String(hit.tripDate || at.slice(0, 10)) } : null;
}

/** Delar som är värda att följa: inte biljetten (den följs för sig), med hållplatsens id. */
export function followable(leg) {
  return Boolean(leg && leg.kind === 'ride' && !leg.anchor && leg.mode !== 'flight' && leg.from && leg.from.id && leg.from.time);
}

/**
 * Följ delen nu? Från en halvtimme före avgång tills den har kommit (högst tre timmar efter
 * ordinarie ankomst). Bara den närmaste delen och nästa, så att anropen blir få.
 * @param {any[]} rides delarna i ordning
 * @param {(p: any) => number} ms klocktid för en punkt
 */
export function ridesToFollow(rides, now, ms) {
  const open = [];
  rides.forEach((r, i) => {
    const dep = ms(r.from);
    let arr = ms(r.to);
    if (arr < dep) arr += 86_400_000;
    if (r.live && r.live.arrived) return;
    // Följs högst tre timmar efter ordinarie ankomst (en sen tur är inte framme bara för att tiden gått).
    if (now > arr + 3 * 3600_000) return;
    open.push(i);
  });
  if (open.length === 0 || ms(rides[open[0]].from) - now > 30 * 60_000) return [];
  return open.slice(0, 2).filter((i) => followable(rides[i]));
}

/** Turens hållplatser → samma läge som för ett tåg, med hållplatsernas id först. */
export function rideLiveFromTrip(stops, leg) {
  const list = (Array.isArray(stops) ? stops : []).map((s) => ({ ...s, name: s.name }));
  // Id från ResRobot och Trafiklab är samma hållplatsområde: byt namn till delens namn när id stämmer,
  // så att jämförelsen i trainLive träffar även när namnen skrivs olika.
  for (const s of list) {
    if (leg.from.id && s.areaId === leg.from.id) s.name = leg.from.name;
    if (leg.to.id && s.areaId === leg.to.id) s.name = leg.to.name;
  }
  const live = trainLive(list, leg.from.name, leg.to.name);
  if (!live) return null;
  // Trafiklab ger prognoser, inte rapporterade tider: en buss i tid får aldrig en "faktisk" tid.
  // Turen har gått eller kommit när den väntade tiden har passerat (`passed` i tripJourney).
  const from = list.find((s) => s.name === leg.from.name);
  const to = list.find((s, i) => i > list.indexOf(from) && s.name === leg.to.name);
  return {
    ...live,
    departed: live.departed || Boolean(from && from.passed),
    arrived: live.arrived || Boolean(to && to.passed),
    // Ingen "Invänta tid" i Trafiklabs data; störningstexten följer med som orsak.
    unknown: false,
    // Turens hela sträcka avgör vilken ersättningsregel som gäller.
    km: routeKm(list),
  };
}

/** Lägg in livedelarna i resan: ny tid, inställt och läget. `lives` är index → trainLive-svar. */
export function withRidesLive(trip, lives) {
  if (!lives || Object.keys(lives).length === 0) return trip;
  let n = -1;
  const legs = trip.legs.map((l) => {
    if (l.kind !== 'ride') return l;
    n += 1;
    const live = lives[n];
    if (!live) return l;
    return {
      ...l,
      cancelled: Boolean(live.cancelled),
      from: { ...l.from, rtTime: live.rtTime && live.rtTime !== l.from.time ? live.rtTime : l.from.rtTime },
      to: { ...l.to, rtTime: live.arrRt && live.arrRt !== l.to.time ? live.arrRt : l.to.rtTime },
      live: {
        departed: Boolean(live.departed),
        arrived: Boolean(live.arrived),
        unknown: Boolean(live.unknown),
        reason: live.reason || '',
        where: live.where || '',
        cancelled: Boolean(live.cancelled),
        endsAt: live.endsAt || '',
        busFrom: '',
        prelim: false,
        km: live.km ?? null,
      },
    };
  });
  return { ...trip, legs };
}
