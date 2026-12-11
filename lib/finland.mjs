/**
 * Finland: VR:s tåg i realtid ur Digitraffic (Fintraffic, rata.digitraffic.fi, CC BY 4.0, ingen
 * nyckel) och lokaltrafik (HSL, Waltti-städerna m.fl.) ur Digitransit (api.digitransit.fi), som
 * kräver en gratis nyckel (DIGITRANSIT_KEY). Utan nyckel finns bara tågen.
 * Rena funktioner, testade i test/finland.test.mjs.
 */
import { foldName, nordicRow, tidyRows } from './nordicRow.mjs';

/** VR-station: "fit:HKI". Digitransit-hållplats eller station: "fil:stop:HSL:1040129", "fil:station:HSL:1000004". */
export const FI_TRAIN_PREFIX = 'fit:';
export const FI_LOCAL_PREFIX = 'fil:';
export const DIGITRAFFIC_RAIL = 'https://rata.digitraffic.fi/api/v1';
export const DIGITRANSIT_ROUTING = 'https://api.digitransit.fi/routing/v2/finland/gtfs/v1';
export const DIGITRANSIT_GEOCODING = 'https://api.digitransit.fi/geocoding/v1/autocomplete';
export const FI_RAIL_CREDIT = 'Källa: Fintraffic / digitraffic.fi, licens CC 4.0 BY';
export const FI_LOCAL_CREDIT = 'Källa: Digitransit (HSL, Fintraffic m.fl.), licens CC 4.0 BY';

/** Svenska namn på finska orter med tåg, för sökningen. Nyckeln är det finska namnet. */
export const FI_SWEDISH = {
  Helsinki: 'Helsingfors',
  Turku: 'Åbo',
  Tampere: 'Tammerfors',
  Oulu: 'Uleåborg',
  Vaasa: 'Vasa',
  Espoo: 'Esbo',
  Lahti: 'Lahtis',
  Tornio: 'Torneå',
  Karjaa: 'Karis',
  Tammisaari: 'Ekenäs',
  Kerava: 'Kervo',
  Tikkurila: 'Dickursby',
  Lappeenranta: 'Villmanstrand',
  Kajaani: 'Kajana',
  Kokkola: 'Karleby',
  Pietarsaari: 'Jakobstad',
  Hämeenlinna: 'Tavastehus',
  Kauniainen: 'Grankulla',
  Pasila: 'Böle',
  Seinäjoki: 'Östermyra',
  Raahe: 'Brahestad',
  Kouvola: 'Kouvola',
  Riihimäki: 'Riihimäki',
  Lentoasema: 'Flygplatsen',
};

const baseName = (name) => String(name || '').replace(/\s+(asema|station)$/i, '').trim();

/** Digitraffics stationslista → [{ code, name, sv, lat, lon }], bara stationer med persontrafik i Finland. */
export function parseRailStations(list) {
  return (Array.isArray(list) ? list : [])
    .filter((s) => s && s.passengerTraffic && s.stationShortCode && (s.countryCode || 'FI') === 'FI')
    .map((s) => {
      const name = baseName(s.stationName);
      const first = name.split(/[\s-]/)[0];
      const sv = FI_SWEDISH[name] || (FI_SWEDISH[first] && first !== name ? name.replace(first, FI_SWEDISH[first]) : '');
      return { code: String(s.stationShortCode), name, sv: sv && sv !== name ? sv : '', lat: Number(s.latitude), lon: Number(s.longitude) };
    });
}

/** Sökträffar bland VR-stationerna, på finska eller svenska namnet ("Åbo", "Turku"). */
export function searchRailStations(stations, q, limit = 2) {
  const query = foldName(q);
  if (query.length < 3) return [];
  const scored = [];
  for (const s of stations || []) {
    const names = [s.sv, s.name].filter(Boolean).map(foldName);
    const score = names.some((n) => n === query) ? 0 : names.some((n) => n.startsWith(query)) ? 1 : -1;
    if (score >= 0) scored.push({ score, s });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.s.name.length - b.s.name.length)
    .slice(0, limit)
    .map(({ s }) => ({
      id: `${FI_TRAIN_PREFIX}${s.code}`,
      name: s.sv ? `${s.sv} (${s.name})` : s.name,
      place: 'Finland',
      modes: ['Tåg'],
    }));
}

/** Stationskoden ur ett tavel-id, eller ''. */
export function railCode(stopId) {
  const code = String(stopId || '').slice(FI_TRAIN_PREFIX.length);
  return /^[A-ZÄÖÅ0-9]{1,6}$/i.test(code) ? code.toUpperCase() : '';
}

/**
 * Orsaken till förseningen (Digitraffic timeTableRows[].causes, backendpanelen runda 2):
 * den senaste orsaken fram till den här stationen. Namnen kommer ur
 * metadata/cause-category-codes (finska; flödet har inga svenska namn). '' om ingen finns.
 */
export function delayCause(rows, hereIndex, causeNames = {}) {
  const list = Array.isArray(rows) ? rows.slice(0, hereIndex + 1) : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const causes = Array.isArray(list[i].causes) ? list[i].causes : [];
    for (const c of causes) {
      const name = causeNames[c && c.categoryCode];
      if (name) return `Orsak enligt VR: ${name}`;
    }
  }
  return '';
}

/** metadata/cause-category-codes → { kod: namn }, bara de som gäller i dag. */
export function causeNameMap(list, nowIso = new Date().toISOString()) {
  const day = nowIso.slice(0, 10);
  const out = {};
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || !c.categoryCode || !c.categoryName) continue;
    if (c.validTo && String(c.validTo).slice(0, 10) < day) continue;
    out[c.categoryCode] = String(c.categoryName).trim();
  }
  return out;
}

/** Digitraffics live-trains-svar för en station → tavelrader. */
export function vrBoard(trains, code, direction, nowLocal, toLocal, namesByCode = {}, causeNames = {}) {
  const arrivals = direction === 'arrivals';
  const type = arrivals ? 'ARRIVAL' : 'DEPARTURE';
  const name = (c) => {
    const st = namesByCode[c];
    return st ? st.sv || st.name : c;
  };
  const rows = [];
  for (const t of Array.isArray(trains) ? trains : []) {
    if (!t || t.trainCategory === 'Cargo' || t.trainCategory === 'Shunting') continue;
    const tt = Array.isArray(t.timeTableRows) ? t.timeTableRows : [];
    const here = tt.find((r) => r.stationShortCode === code && r.type === type && r.trainStopping !== false && r.commercialStop !== false);
    if (!here) continue;
    const stops = tt.filter((r) => r.trainStopping !== false && r.commercialStop !== false);
    const end = arrivals ? stops[0] : stops[stops.length - 1];
    if (!end) continue;
    // Ringbanan (I och P) börjar och slutar i Helsingfors: målet är flygplatsen på vägen, inte
    // HKI, annars försvann tågen till flygplatsen från tavlan (buggpanelen).
    const ring = end.stationShortCode === code && stops[0]?.stationShortCode === stops[stops.length - 1]?.stationShortCode;
    if (end.stationShortCode === code && !ring) continue;
    const via = ring ? stops.find((r) => r.stationShortCode === 'LEN') || stops[Math.floor(stops.length / 2)] : null;
    const commuter = Boolean(t.commuterLineID);
    const expected = here.actualTime || here.liveEstimateTime || '';
    const cause = here.differenceInMinutes > 0 || t.cancelled ? delayCause(tt, tt.indexOf(here), causeNames) : '';
    rows.push(
      nordicRow(
        {
          id: `fit-${t.trainNumber}-${t.departureDate || ''}`,
          line: commuter ? `Pendeltåg ${t.commuterLineID}` : `${t.trainType || 'Tåg'} ${t.trainNumber}`,
          trainNumber: String(t.trainNumber || ''),
          operator: String(t.operatorShortCode || 'vr').toUpperCase(),
          destination: via ? `${via.stationShortCode === 'LEN' && !namesByCode.LEN ? 'Helsingfors-Vanda flygplats' : name(via.stationShortCode)} (ringbanan)` : name(end.stationShortCode),
          planned: here.scheduledTime,
          expected,
          realtime: Boolean(expected),
          cancelled: Boolean(t.cancelled || here.cancelled),
          track: here.commercialTrack ? `Spår ${here.commercialTrack}` : '',
          mode: commuter ? 'commuter' : 'train',
          ...(cause ? { deviation: cause } : {}),
        },
        direction,
        toLocal
      )
    );
  }
  return tidyRows(rows, nowLocal);
}

/** "fil:stop:HSL:1040129" → { kind: 'stop', id: 'HSL:1040129' }, annars null. */
export function localStop(stopId) {
  const m = /^(stop|station):([A-Za-z0-9_-]{1,20}:[A-Za-z0-9_.-]{1,40})$/.exec(String(stopId || '').slice(FI_LOCAL_PREFIX.length));
  return m ? { kind: m[1], id: m[2] } : null;
}

/** GraphQL-frågan för Digitransit (OTP, GTFS-schemat). */
export function digitransitQuery(stop, direction, count = 40) {
  const fields = `scheduledDeparture realtimeDeparture scheduledArrival realtimeArrival realtime realtimeState serviceDay headsign
      stop { platformCode }
      trip { gtfsId route { shortName longName mode agency { name } } }`;
  return {
    query: `query Board($id: String!, $n: Int!, $pick: Boolean!) {
  ${stop.kind}(id: $id) {
    name
    stoptimesWithoutPatterns(numberOfDepartures: $n, timeRange: 86400, omitNonPickups: $pick, omitCanceled: false) {
      ${fields}
    }
  }
}`,
    variables: { id: stop.id, n: count, pick: direction !== 'arrivals' },
  };
}

const DT_MODE = { BUS: ['bus', 'Buss'], RAIL: ['commuter', 'Tåg'], TRAM: ['tram', 'Spårvagn'], SUBWAY: ['subway', 'Metro'], FERRY: ['ferry', 'Båt'] };

/** Digitransits svar → tavelrader. Tiderna är sekunder efter tjänstedygnets början (serviceDay). */
export function digitransitBoard(data, stop, direction, nowLocal, toLocal) {
  const times = data?.data?.[stop.kind]?.stoptimesWithoutPatterns;
  if (!Array.isArray(times)) return [];
  const arrivals = direction === 'arrivals';
  const iso = (day, sec) => (Number.isFinite(day) && Number.isFinite(sec) ? new Date((day + sec) * 1000).toISOString() : '');
  const rows = times.map((s, i) => {
    const route = s.trip?.route || {};
    const [mode, word] = DT_MODE[String(route.mode || '').toUpperCase()] || ['bus', 'Linje'];
    const day = Number(s.serviceDay);
    const planned = iso(day, Number(arrivals ? s.scheduledArrival : s.scheduledDeparture));
    if (!planned) return null;
    const expected = s.realtime ? iso(day, Number(arrivals ? s.realtimeArrival : s.realtimeDeparture)) : '';
    const code = String(route.shortName || '').trim();
    const platform = String(s.stop?.platformCode || '').trim();
    return nordicRow(
      {
        id: `fil-${s.trip?.gtfsId || i}-${planned}`,
        line: code ? `${word} ${code}` : word,
        operator: String(route.agency?.name || '').trim(),
        destination: String(s.headsign || route.longName || '').trim(),
        planned,
        expected,
        realtime: Boolean(s.realtime),
        cancelled: String(s.realtimeState || '') === 'CANCELED',
        track: platform ? `${mode === 'commuter' ? 'Spår' : 'Läge'} ${platform}` : '',
        mode,
      },
      direction,
      toLocal
    );
  });
  return tidyRows(rows, nowLocal);
}

/** Digitransits geocoder (Pelias) → sökträffar för hållplatser och stationer i Finland. */
export function digitransitHits(geojson, q, limit = 3) {
  const query = foldName(q);
  if (query.length < 3) return [];
  const out = [];
  const seen = new Set();
  for (const f of Array.isArray(geojson?.features) ? geojson.features : []) {
    const p = f?.properties || {};
    const layer = p.layer === 'station' ? 'station' : p.layer === 'stop' ? 'stop' : '';
    if (!layer) continue;
    const id = String(p.id || '').replace(/^GTFS:/, '').replace(/#.*$/, '');
    if (!/^[A-Za-z0-9_-]{1,20}:[A-Za-z0-9_.-]{1,40}$/.test(id)) continue;
    const name = String(p.name || '').trim();
    if (!name || !foldName(name).startsWith(query)) continue;
    const key = `${foldName(name)}|${p.localadmin || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const modes = Array.from(
      new Set((p.addendum?.GTFS?.modes || []).map((m) => (DT_MODE[String(m).toUpperCase()] || [])[1]).filter(Boolean))
    );
    const town = String(p.localadmin || p.locality || '').trim();
    // Digitransits Finlandsrouter har också Estland (Tallinn med flera).
    const country = /^(EST|EE)$/i.test(String(p.country_a || p.country_code || '')) || /^(estonia|eesti)$/i.test(String(p.country || '')) ? 'Estland' : 'Finland';
    out.push({
      id: `${FI_LOCAL_PREFIX}${layer}:${id}`,
      name,
      place: town ? `${town}, ${country}` : country,
      ...(modes.length ? { modes } : {}),
    });
    if (out.length >= limit) break;
  }
  return out;
}
