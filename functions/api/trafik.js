import { flightCacheSeconds } from '../../lib/flightRefresh.mjs';
import { saysSomething } from '../../lib/disruptionText.mjs';
import { historyRows, saveHistory } from '../../lib/history.mjs';
import { AIRPORTS, LATER_DAY_CACHE_SECONDS, airportByIata, datesToFetch, flightBoard, flightsOnDay, futureFlightDay, utcDatesForDay, normalizeFlight, pick as pickField, waitTimes } from '../../lib/flights.mjs';
import { hubBoard, servesAirport } from '../../lib/hubFlights.mjs';
import { AVINOR_AIRLINE_NAMES, AVINOR_AIRPORT_NAMES, AVINOR_FLIGHTS, avinorBoard, parseNames } from '../../lib/avinor.mjs';
import { countDepartures, departuresByHour, typicalDay } from '../../lib/queueForecast.mjs';
import { departureRows, latestQueues, logDepartures, logQueues, queueRows } from '../../lib/queueLog.mjs';
import { dropRenumbered, mergeSameTrains, missingTrains, pickRun, trainJourney } from '../../lib/trains.mjs';
import { applyGps, tripJourney, uniqueAlerts } from '../../lib/trips.mjs';
import { locateOnRoute, sameStopArea, skippedStops, vehiclePositions } from '../../lib/gtfsrt.mjs';
import { FERRY_PREFIX, ferryBoard, ferryHarbors, searchFerryHarbors } from '../../lib/ferries.mjs';
import { DIGITRAFFIC_PORT_CALLS, DIGITRAFFIC_VISITS, SEA_PREFIX, normalizeCalls, seaBoard, seaPortByLocode, searchSeaPorts } from '../../lib/seaFerries.mjs';
import { SWEDISH_PORT_PREFIX, realtimeLocodes, searchSwedishPorts, swedishFerryBoard, swedishPortByCode } from '../../lib/swedishFerries.mjs';
import { stopsAfter } from '../../lib/transferMatch.mjs';
import { searchCoachOperators } from '../../lib/coachOperators.mjs';
import { pickSearchHits, rankSearchHits, stationBase } from '../../lib/searchHits.mjs';
import { destinationCandidates, laterFrom, latestOfSameRide, longFirstWalk, longWait, withLaterStart, mapTrips, mergeStarts, minusMinutes, nameEnds, pickDestination, safeEnd, withStartWalk } from '../../lib/plan.mjs';
import { parseStockholm, stockholmClock, stockholmDay } from '../../lib/sweTime.mjs';
import { SURE, geoapifyPlaces, kmBetween, photonPlaces, placeScore, rankPlaces, splitAddress } from '../../lib/places.mjs';
import { findInShard, shardKey } from '../../lib/addressBook.mjs';
import { correctName, correctQuery, correctionTarget, prepareNames, restoreDiacritics, shardsFor, swedishForms, vowelShardsFor } from '../../lib/spelling.mjs';
import { trafficForCounty } from '../../lib/countyTraffic.mjs';
import { foldPlace } from '../../lib/transferMatch.mjs';
import { allowedLicense, nearestStation, systemsNear } from '../../lib/mobility.mjs';
import { funFact, pickTrivia, wikiArticleUrl, wikiQueryUrl } from '../../lib/trivia.mjs';
import { badBody, evaluateHealth, evaluateHours, isFailure, sourceOf } from '../../lib/health.mjs';
import { shortLineName, trackText } from '../../lib/lineNames.mjs';
import { summarize } from '../../lib/punctuality.mjs';
import { BACKFILL_DAYS, STATS_DAYS, hasOwnPage, hourRows, missingHours, statsFor, summarizeTrains } from '../../lib/trainStats.mjs';
import { fillShell, indexPage, isIndexable, missingPage, routePage, routeSlug, statStops, trainPage, trainPath, trainRecord, trainSitemap } from '../../lib/trainPage.mjs';
import { isLongRoute, routeKm } from '../../lib/compensationRule.mjs';
import { compensationLink } from '../../lib/compensation.ts';
import { rainSoon, smhiUrls } from '../../lib/rain.mjs';
import { weeklyStats } from '../../lib/usage.mjs';
import { MAX_DRIVE_KM, crowKm, parseOsrmRoute, parseRoute, roundPoint } from '../../lib/drive.mjs';
import { CAMERA_MAX_M, FERRY_EVENT_M, WEATHER_MAX_M, ferryRouteLines, nearestTo, parseCameras, parseWeather, routeForHarbor } from '../../lib/ferryRoad.mjs';
import { eventsAlong, flowDelayAlong, parseSituations, parseTrafficFlow, routeLine, thinLine } from '../../lib/roadEvents.mjs';
import { statsHtml } from '../../lib/statsPage.mjs';
import { conditionAlong, parseRoadConditions } from '../../lib/roadCondition.mjs';
import { messagesForStation, parseOperativeEvents } from '../../lib/trainMessages.mjs';
import { KRIS_URL, crisisItems } from '../../lib/crisis.mjs';
import { STATION_MESSAGE_INCLUDE, noticesForStation, parseStationMessages } from '../../lib/stationMessages.mjs';
import { EXTRA_FIELDS, NOTE_FIELDS, announcementNotes, expectedIso, viaSignatures } from '../../lib/trainNotes.mjs';
import { occupancyLevel } from '../../lib/occupancy.mjs';
import { pickRideTrip } from '../../lib/rideLive.mjs';
import { SMHI_WARNINGS, activeWarnings, warningsAt } from '../../lib/weatherWarnings.mjs';
import { PLANNED_DAYS, parseSlDeviations, parseVtSituations, railItems, sortItems, weatherItems, fold as foldText } from '../../lib/disruptionsPage.mjs';
import { ALERT_OPERATORS, alertItems, lineMentioned, readServiceAlerts } from '../../lib/serviceAlerts.mjs';
import { legNotes } from '../../lib/legNotes.mjs';
import { NOBIL_SEARCH, OVERPASS, PARK_RADIUS_M, overpassQuery, parseNobil, parseOverpass } from '../../lib/carPark.mjs';
import { DB_OPENBOARDS, DB_STADA, DE_PREFIX, dbBoard, evaOf, knownStationHits, openBoardsRequest, stadaHits } from '../../lib/germany.mjs';
import { createBadQueryMemo, tvQueryLabel } from '../../lib/tvQuery.mjs';
import { ENTUR_CLIENT, ENTUR_GEOCODER, ENTUR_JP, ENTUR_PREFIX, enturBoard, enturBoardQuery, enturHits, enturStopId } from '../../lib/entur.mjs';
import { DK_PREFIX, danishBoard, danishHits, danishStopId, queryKey as danishQueryKey, shardOf as danishShardOf } from '../../lib/denmark.mjs';
import {
  DIGITRAFFIC_RAIL,
  DIGITRANSIT_GEOCODING,
  DIGITRANSIT_ROUTING,
  FI_LOCAL_PREFIX,
  FI_TRAIN_PREFIX,
  digitransitBoard,
  digitransitHits,
  digitransitQuery,
  localStop,
  parseRailStations,
  railCode,
  searchRailStations,
  vrBoard,
  causeNameMap,
} from '../../lib/finland.mjs';

function parseTimeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const parts = timeStr.trim().split(':');
  if (parts.length < 2) return null;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

function getDelayMinutes(scheduledTime, estimatedTime, scheduledDate, rtDate) {
  const schedMin = parseTimeToMinutes(scheduledTime);
  const estMin = parseTimeToMinutes(estimatedTime);
  if (schedMin === null || estMin === null) return null;

  let diff = estMin - schedMin;
  if (scheduledDate && rtDate && scheduledDate !== rtDate) {
    if (rtDate > scheduledDate) {
      diff += 24 * 60;
    } else if (rtDate < scheduledDate) {
      diff -= 24 * 60;
    }
  } else if (diff < -12 * 60) {
    diff += 24 * 60;
  } else if (diff > 12 * 60) {
    diff -= 24 * 60;
  }

  return diff;
}

function extractClockTime(isoOrDateTimeStr) {
  if (!isoOrDateTimeStr || typeof isoOrDateTimeStr !== 'string') return '';
  const match = isoOrDateTimeStr.match(/T(\d{2}:\d{2})/);
  if (match && match[1]) return match[1];
  const hhmm = isoOrDateTimeStr.match(/(\d{2}:\d{2})/);
  return hhmm ? hhmm[1] : '';
}

function cleanPlaceName(rawName) {
  if (!rawName || typeof rawName !== 'string') return '';
  return rawName
    .replace(/\s*\([^)]*\bkn\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeStationKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\b(centralstation|central|station|c)\b/gi, '')
    .replace(/[^a-zåäö0-9]/gi, '')
    .trim();
}

function classifyTransportMode(catCode, catOut) {
  const code = String(catCode || '').trim();
  const label = String(catOut || '').toLowerCase();

  if (code === '5' || label.includes('tunnelbana') || label.includes('metro')) {
    return 'subway';
  }

  if (
    code === '6' ||
    label.includes('spårvagn') ||
    label.includes('sparvag') ||
    label.includes('tram') ||
    label.includes('lokalbana')
  ) {
    return 'tram';
  }

  if (
    code === '4' ||
    label.includes('pendel') ||
    label.includes('pågatåg') ||
    label.includes('länstrafik - tåg')
  ) {
    return 'commuter';
  }

  if (
    ['1', '2'].includes(code) ||
    label.includes('tåg') ||
    label.includes('tag') ||
    label.includes('train') ||
    label.includes('snabbtåg') ||
    label.includes('regional')
  ) {
    return 'train';
  }

  if (['3', '7'].includes(code) || label.includes('buss') || label.includes('bus')) {
    return 'bus';
  }

  if (code === '8' || label.includes('färja') || label.includes('båt') || label.includes('ferry')) {
    return 'ferry';
  }

  return 'other';
}

// ---------------------------------------------------------------------------
// Gemensamt
// ---------------------------------------------------------------------------

const TRAFIKVERKET_URL = 'https://api.trafikinfo.trafikverket.se/v2/data.json';
const REALTIME_BASE = 'https://realtime-api.trafiklab.se/v1';
const RESROBOT_BASE = 'https://api.resrobot.se/v2.1';

/** Hur länge en avgångstavla cachas i Cloudflare (sekunder). Trafiklab cachar själva i 60 s. */
// Samma som appens uppdatering (30 s): varje hållplats kostar då högst två anrop i minuten.
const BOARD_CACHE_SECONDS = 30;
/** Hur länge Trafikverkets stationslista cachas (sekunder). */
const STATION_LIST_CACHE_SECONDS = 24 * 60 * 60;

// Inget Access-Control-Allow-Origin: API:t är bara till för alltiditid.se själv. Andra
// webbplatser ska inte kunna bygga på det och förbruka kvoterna hos Trafiklab och Swedavia.
const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
};

/** Hur länge ett svar på hållplatssök sparas i Cloudflare (sekunder). Hållplatser byter sällan namn. */
const SEARCH_CACHE_SECONDS = 60 * 60;

const BOARD_MODES = new Set(['all', 'subway', 'commuter', 'tram', 'bus', 'train', 'ferry']);

/**
 * Tavlans adress med bara de parametrar som påverkar svaret, i fast ordning. Används både
 * som cachenyckel och för hämtningen, så att extra eller omkastade parametrar inte ger
 * nya anrop till Trafiklab.
 */
export function boardRequestUrl(url) {
  const p = url.searchParams;
  const out = new URL('https://alltiditid.se/api/trafik');
  out.searchParams.set('action', 'departures');
  out.searchParams.set('stopId', (p.get('stopId') || '740000001').trim());
  out.searchParams.set('stopName', (p.get('stopName') || '').trim().slice(0, 80));
  const mode = p.get('mode') || 'all';
  out.searchParams.set('mode', BOARD_MODES.has(mode) ? mode : 'all');
  out.searchParams.set('direction', p.get('direction') === 'arrivals' ? 'arrivals' : 'departures');
  const time = p.get('time') || '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(time)) out.searchParams.set('time', time);
  return out;
}

/** Cachenyckel för hållplatssök: samma sökord oavsett stora och små bokstäver eller mellanslag. */
export function searchCacheKey(url) {
  const q = (url.searchParams.get('q') || '').trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 80);
  return new Request(`https://cache.alltiditid.se/search-v2/${encodeURIComponent(q)}`);
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

function getCache() {
  // caches.default finns i Cloudflare men inte i alla testmiljöer.
  return typeof caches !== 'undefined' && caches.default ? caches.default : null;
}

async function cacheGet(key) {
  const cache = getCache();
  if (!cache) return null;
  try {
    return await cache.match(key);
  } catch {
    return null;
  }
}

/**
 * Ett fel hos en källa sparas en kort stund, så att nästa besökare får sparad data direkt
 * i stället för ett nytt anrop som också felar och tar av dygnets kvot.
 */
function failKey(name) {
  return new Request(`https://cache.alltiditid.se/fel-v1/${encodeURIComponent(name)}`);
}
async function failedRecently(name) {
  return Boolean(await cacheGet(failKey(name)));
}
async function markFailed(name, context, seconds = 60) {
  await cachePut(failKey(name), new Response('1', { headers: { 'Cache-Control': `max-age=${seconds}` } }), context);
}

async function cachePut(key, response, context) {
  const cache = getCache();
  if (!cache) return;
  const put = cache.put(key, response).catch(() => {});
  if (context && typeof context.waitUntil === 'function') {
    context.waitUntil(put);
  } else {
    await put;
  }
}


/** Klocktid (HH:MM) i svensk tid för en tidpunkt med tidszon, t.ex. från Trafikverket. */
function swedishClock(isoWithZone) {
  if (!isoWithZone) return '';
  const ms = Date.parse(isoWithZone);
  if (Number.isNaN(ms)) return extractClockTime(isoWithZone);
  try {
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Stockholm',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return extractClockTime(isoWithZone);
  }
}

/** Datum och klocktid (YYYY-MM-DDTHH:MM) i svensk tid för en tidpunkt med tidszon. */
function swedishDateTime(isoWithZone) {
  const ms = Date.parse(isoWithZone);
  if (Number.isNaN(ms)) return String(isoWithZone || '').slice(0, 16);
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Stockholm',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
        .formatToParts(new Date(ms))
        .map((p) => [p.type, p.value])
    );
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  } catch {
    return String(isoWithZone || '').slice(0, 16);
  }
}

/** Lägger till minuter på en lokal tid 'YYYY-MM-DDTHH:MM' (utan tidszon) och returnerar samma format. */
function addMinutesLocal(local, minutes) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(local || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + (minutes || 0) * 60000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/**
 * Minuter mellan två lokala tider 'YYYY-MM-DDTHH:MM', räknat på hela minuter (sekunder
 * kapas på båda sidor). Då stämmer "+6" alltid med klockslagen 18:32 → 18:38.
 */
function minutesBetweenLocal(fromLocal, toLocal) {
  const a = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(fromLocal || ''));
  const b = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(toLocal || ''));
  if (!a || !b) return null;
  const ms = (m) => Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return Math.round((ms(b) - ms(a)) / 60000);
}

/** "Spår 4" för spårtrafik, "Läge J" för buss, spårvagn och båt – som på skyltarna. */
function trackLabelFor(value, mode) {
  return trackText(value, mode);
}

// ---------------------------------------------------------------------------
// Trafikverket (tåg): spår, förseningar, inställda och avvikelser
// ---------------------------------------------------------------------------

/** "POINT (18.0583 59.3301)" → { lat, lon }, annars inget. */
function wgsPoint(wkt) {
  const m = /POINT\s*\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/i.exec(String(wkt || ''));
  if (!m) return {};
  const lon = Number(m[1]);
  const lat = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 } : {};
}

/** Hämtar alla annonserade stationer (namn + signatur), cachat ett dygn. */
async function fetchTrafikverketStations(trafikverketKey, context) {
  const cacheKey = new Request('https://cache.alltiditid.se/trafikverket/stations-v3');
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Läs om nedan
    }
  }

  // Schema 1.4 (har Deleted); 1.0 bara som reserv om Trafikverket inte godtar frågan.
  const xmlBody = (version) => `<REQUEST>
  <LOGIN authenticationkey="${trafikverketKey}" />
  <QUERY objecttype="TrainStation" schemaversion="${version}">
    <FILTER>
      <EQ name="Advertised" value="true" />
    </FILTER>
    <INCLUDE>LocationSignature</INCLUDE>
    <INCLUDE>AdvertisedLocationName</INCLUDE>
    <INCLUDE>AdvertisedShortLocationName</INCLUDE>
    <INCLUDE>Geometry.WGS84</INCLUDE>
    ${version === '1.0' ? '' : '<INCLUDE>Deleted</INCLUDE>'}
  </QUERY>
</REQUEST>`;
  if (await failedRecently('tv-stationer')) return [];

  try {
    const post = (version) =>
      upstreamFetch(TRAFIKVERKET_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8' },
        body: xmlBody(version),
      });
    let res = await post('1.4');
    if (res.status === 400) res = await post('1.0');
    if (!res.ok) {
      await markFailed('tv-stationer', context);
      return [];
    }
    const data = await res.json();
    const stations = (data?.RESPONSE?.RESULT?.[0]?.TrainStation || [])
      .filter((st) => st && st.LocationSignature && st.Deleted !== true)
      .map((st) => ({
        signature: String(st.LocationSignature).trim(),
        name: String(st.AdvertisedLocationName || ''),
        shortName: String(st.AdvertisedShortLocationName || ''),
        // "POINT (18.0583 59.3301)": var stationen ligger, för att välja påstigning närmast en.
        ...wgsPoint(st.Geometry && st.Geometry.WGS84),
      }));

    if (stations.length > 0) {
      await cachePut(
        cacheKey,
        new Response(JSON.stringify(stations), {
          headers: { 'Cache-Control': `max-age=${STATION_LIST_CACHE_SECONDS}` },
        }),
        context
      );
    }
    return stations;
  } catch {
    return [];
  }
}

/**
 * Hittar Trafikverkets stationssignatur för ett stationsnamn.
 * Exakt namnmatchning först; delmatchning bara om den är entydig.
 * Hittas ingen signatur returneras '' och Trafikverket-data används inte alls
 * (tidigare blandades då tider från andra stationer längs sträckan in).
 */
/**
 * Nycklar att jämföra ett hållplatsnamn med Trafikverkets stationsnamn.
 * Trafiklab skriver t.ex. "Arlanda Södra/ Arlanda Express" medan Trafikverket
 * förkortar väderstrecket ("Arlanda S"), så båda formerna provas.
 */
function stationKeyVariants(name) {
  const key = normalizeStationKey(String(name || '').split('/')[0]);
  if (!key) return [];
  const variants = [key];
  const m = /^(.+?)(södra|norra|östra|västra)$/.exec(key);
  if (m) variants.push(m[1] + { södra: 's', norra: 'n', östra: 'ö', västra: 'v' }[m[2]]);
  return variants;
}

export function findLocationSignature(stations, stopName) {
  const variants = stationKeyVariants(stopName);
  if (variants.length === 0) return '';
  const targetKey = variants[0];

  for (const key of variants) {
    const exact = stations.filter(
      (st) =>
        normalizeStationKey(st.name) === key ||
        (st.shortName && normalizeStationKey(st.shortName) === key)
    );
    if (exact.length >= 1) {
      // Flera stationer med samma nyckel: ta den vars hela namn stämmer, annars ingen alls
      // hellre än en godtycklig (backendpanelen runda 2, punkt 12).
      const sigs = new Set(exact.map((st) => st.signature));
      if (sigs.size === 1) return exact[0].signature;
      const byName = exact.filter((st) => normalizeStationKey(st.name) === key);
      const nameSigs = new Set(byName.map((st) => st.signature));
      return nameSigs.size === 1 ? byName[0].signature : '';
    }
  }

  const partial = stations.filter((st) => {
    const key = normalizeStationKey(st.name);
    return key && (key.startsWith(targetKey) || targetKey.startsWith(key));
  });
  return partial.length === 1 ? partial[0].signature : '';
}

/**
 * Hämtar Trafikverkets annonseringar för givna tågnummer vid en station.
 * Nyckel i kartan: `${tågnummer}|${annonserad tid som YYYY-MM-DDTHH:MM}` så att
 * samma tågnummer vid olika tider eller dagar aldrig blandas ihop.
 */
async function fetchTrafikverketStationUpdates(
  trafikverketKey,
  stopName,
  trainNumbers,
  activityType,
  context
) {
  const updatesMap = new Map();
  if (!trafikverketKey || !Array.isArray(trainNumbers) || trainNumbers.length === 0) {
    return updatesMap;
  }

  const uniqueTrains = Array.from(
    new Set(
      trainNumbers
        .map((n) => String(n || '').trim().replace(/[^a-zA-Z0-9_-]/g, ''))
        .filter(Boolean)
    )
  ).slice(0, 50);
  if (uniqueTrains.length === 0) return updatesMap;

  const stations = await fetchTrafikverketStations(trafikverketKey, context);
  const locationSignature = findLocationSignature(stations, stopName);
  if (!locationSignature) return updatesMap;

  const now = Date.now();
  const fromIso = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const toIso = new Date(now + 6 * 60 * 60 * 1000).toISOString();
  const tvActivity = activityType === 'arrivals' ? 'Ankomst' : 'Avgang';
  const trainCriteria = uniqueTrains
    .map((num) => `<EQ name="AdvertisedTrainIdent" value="${num}" />`)
    .join('');

  const xmlBody = `<REQUEST>
  <LOGIN authenticationkey="${trafikverketKey}" />
  <QUERY objecttype="TrainAnnouncement" schemaversion="1.9" limit="400">
    <FILTER>
      <AND>
        <EQ name="ActivityType" value="${tvActivity}" />
        <EQ name="LocationSignature" value="${locationSignature}" />
        <GTE name="AdvertisedTimeAtLocation" value="${fromIso}" />
        <LTE name="AdvertisedTimeAtLocation" value="${toIso}" />
        <OR>${trainCriteria}</OR>
      </AND>
    </FILTER>
    <INCLUDE>AdvertisedTrainIdent</INCLUDE>
    <INCLUDE>AdvertisedTimeAtLocation</INCLUDE>
    <INCLUDE>EstimatedTimeAtLocation</INCLUDE>
    <INCLUDE>TimeAtLocation</INCLUDE>
    <INCLUDE>Canceled</INCLUDE>
    <INCLUDE>TrackAtLocation</INCLUDE>
    <INCLUDE>Deviation</INCLUDE>
    <INCLUDE>ActivityType</INCLUDE>
    <INCLUDE>Deleted</INCLUDE>
    <INCLUDE>ToLocation</INCLUDE>
    <INCLUDE>FromLocation</INCLUDE>
    ${NOTE_FIELDS.map((f) => `<INCLUDE>${f}</INCLUDE>`).join('')}
    __EXTRA__
  </QUERY>
</REQUEST>`;
  const nameOf = stationNamer(stations);

  try {
    const post = (extra) =>
      upstreamFetch(TRAFIKVERKET_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8' },
        body: xmlBody.replace('__EXTRA__', extra ? EXTRA_FIELDS.map((f) => `<INCLUDE>${f}</INCLUDE>`).join('') : ''),
      });
    let tvRes = await post(true);
    if (tvRes.status === 400) tvRes = await post(false);
    if (!tvRes.ok) return updatesMap;

    const tvData = await tvRes.json();
    const announcements = tvData?.RESPONSE?.RESULT?.[0]?.TrainAnnouncement || [];

    for (const ann of announcements) {
      const ident = String(ann.AdvertisedTrainIdent || '').trim();
      const advIso = ann.AdvertisedTimeAtLocation;
      const advLocal = swedishDateTime(advIso);
      // Borttagna annonseringar (Deleted) är inga tåg.
      if (!ident || !advLocal || ann.Deleted === true) continue;

      // Ersättningsbuss, påstigning ej tillåten och planerad ny tid (lib/trainNotes.mjs).
      const notes = announcementNotes(ann);
      const estIso = expectedIso(ann);
      const diff = estIso ? minutesBetweenLocal(advLocal, swedishDateTime(estIso)) : null;

      const deviationText = [
        ...notes.texts,
        ...(Array.isArray(ann.Deviation) ? ann.Deviation : [ann.Deviation])
          .map((d) => (d && typeof d === 'object' ? d.Description : d))
          .map((d) => String(d || '').trim())
          .filter(Boolean),
      ].join(' • ');

      // Slutstationen som Trafikverket (och stationens skylt) säger: "Köpenhamn H", inte
      // Trafiklabs "Østerport"; "Göteborg C", inte "Ängelholm" (Nils 11 dec 2026, Lund C).
      const endList = (activityType === 'arrivals' ? ann.FromLocation : ann.ToLocation) || [];
      const ends = (Array.isArray(endList) ? endList : [endList])
        .slice()
        .sort((a, b) => (Number(a && a.Order) || 0) - (Number(b && b.Order) || 0))
        .map((l) => nameOf(String((l && l.LocationName) || '').trim()))
        .filter(Boolean);
      updatesMap.set(`${ident}|${advLocal}`, {
        ident,
        ...(ends.length ? { end: ends[ends.length - 1] } : {}),
        // Trafikverket följer alla tåg i realtid. EstimatedTimeAtLocation finns bara
        // när tåget avviker, så en matchad annonsering utan prognos betyder "i tid".
        hasRealtime: true,
        newTime: diff !== null && diff > 0 ? swedishClock(estIso) : '',
        delayMinutes: diff !== null && diff > 0 ? diff : 0,
        // Signerad avvikelse i minuter: negativ när tåget går eller kommer tidigt.
        offsetMinutes: diff !== null ? diff : 0,
        cancelled: Boolean(ann.Canceled),
        // Har gått (faktisk tid finns), och när det väntas: så att ett sent tåg står kvar tills det gått.
        departed: Boolean(ann.TimeAtLocation),
        expectedLocal: estIso ? swedishDateTime(estIso) : advLocal,
        // En buss går inte från ett spår: spåret visas inte.
        track: ann.TrackAtLocation && !notes.bus ? String(ann.TrackAtLocation).trim() : '',
        deviation: deviationText,
        // Har Trafikverket en egen prognos eller faktisk tid? Annars kan Trafiklabs försening stå kvar.
        estimated: Boolean(ann.EstimatedTimeAtLocation || ann.TimeAtLocation),
        ...(notes.prelim ? { prelim: true } : {}),
        ...(viaSignatures(ann).length ? { via: viaSignatures(ann).map(nameOf).filter(Boolean) } : {}),
        ...(notes.bus ? { bus: notes.bus } : {}),
      });
    }
  } catch {
    // Fortsätt utan Trafikverket-data om de inte svarar
  }

  return updatesMap;
}

/** Namnet på en station från dess signatur (Cst → Stockholm Central). */
function stationNamer(stations) {
  const map = new Map((stations || []).map((st) => [st.signature, st.name]));
  return (sig) => map.get(sig) || '';
}

const TV_INCLUDE = [
  'AdvertisedTrainIdent',
  'AdvertisedTimeAtLocation',
  'EstimatedTimeAtLocation',
  'TimeAtLocation',
  'Canceled',
  'TrackAtLocation',
  'Deviation',
  'ToLocation',
  'FromLocation',
  'ProductInformation',
  'InformationOwner',
  'Advertised',
  'Deleted',
  'ActivityType',
  'LocationSignature',
  'ScheduledDepartureDateTime',
  ...NOTE_FIELDS,
]
  .map((f) => `<INCLUDE>${f}</INCLUDE>`)
  .join('');

async function trafikverketQuery(key, filter, limit = 400) {
  const xmlBody = `<REQUEST>
  <LOGIN authenticationkey="${key}" />
  <QUERY objecttype="TrainAnnouncement" schemaversion="1.9" limit="${limit}" orderby="AdvertisedTimeAtLocation">
    <FILTER>${filter}</FILTER>
    ${TV_INCLUDE}
    __EXTRA__
  </QUERY>
</REQUEST>`;
  const post = (extra) =>
    upstreamFetch(TRAFIKVERKET_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body: xmlBody.replace('__EXTRA__', extra ? EXTRA_FIELDS.map((f) => `<INCLUDE>${f}</INCLUDE>`).join('') : ''),
    });
  let res = await post(true);
  if (res.status === 400) res = await post(false);
  if (!res.ok) throw new Error(`Trafikverket ${res.status}`);
  const data = await res.json();
  // 200 med ERROR (t.ex. ogiltig nyckel) är ett fel, inte "inget tåg" (backendpanelen runda 2).
  const result = data?.RESPONSE?.RESULT?.[0];
  if (result && result.ERROR) throw new Error(`Trafikverket ${String(result.ERROR.MESSAGE || result.ERROR.SOURCE || 'ERROR').slice(0, 60)}`);
  return result?.TrainAnnouncement || [];
}

/**
 * Tåg vid en station som Trafiklab saknar: de som står kvar efter sin tid och de som
 * går mer än en timme fram. Ett anrop till Trafikverket per station.
 */
async function trafikverketMissing(key, stopName, direction, known, context) {
  if (!key || !stopName) return [];
  try {
    const stations = await fetchTrafikverketStations(key, context);
    const sig = findLocationSignature(stations, stopName);
    if (!sig) return [];
    const now = Date.now();
    const filter = `<AND>
        <EQ name="ActivityType" value="${direction === 'arrivals' ? 'Ankomst' : 'Avgang'}" />
        <EQ name="LocationSignature" value="${sig}" />
        <EQ name="Advertised" value="true" />
        <GTE name="AdvertisedTimeAtLocation" value="${new Date(now - 90 * 60000).toISOString()}" />
        <LTE name="AdvertisedTimeAtLocation" value="${new Date(now + 180 * 60000).toISOString()}" />
      </AND>`;
    const announcements = await trafikverketQuery(key, filter, 300);
    return missingTrains({
      announcements,
      known,
      direction,
      nowLocal: swedishDateTime(new Date(now).toISOString()),
      nameOf: stationNamer(stations),
      tvStation: stopName,
    });
  } catch {
    return [];
  }
}

/** Tågets annonseringar för körningen som börjar `date`. Dygnet efter hämtas också, för tåg över midnatt (pickRun). */
async function trainRun(key, number, date) {
  const next = new Date(Date.parse(`${date}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);
  const day = (d) => `<EQ name="ScheduledDepartureDateTime" value="${d}" />`;
  return pickRun(await trafikverketQuery(key, `<AND><EQ name="AdvertisedTrainIdent" value="${number}" /><OR>${day(date)}${day(next)}</OR></AND>`, 800), date);
}

/** action=train&number=532: tågets hela resa i dag (eller i går, om det går över midnatt). */
async function handleTrain(url, keys, context) {
  const number = String(url.searchParams.get('number') || '').trim();
  if (!/^\d{1,6}$/.test(number)) return jsonResponse({ error: 'Ange ett tågnummer.' }, 400);
  if (!keys.trafikverket) return jsonResponse({ error: 'Tåginformation saknas just nu.' }, 503);
  const stations = await fetchTrafikverketStations(keys.trafikverket, context);
  const nameOf = stationNamer(stations);
  const nowIso = new Date().toISOString();
  const today = swedishDateTime(nowIso).slice(0, 10);
  // Ett bokat tåg en annan dag ("Jag har en biljett"): bara den dagen, högst en månad fram.
  const asked = String(url.searchParams.get('date') || '');
  // Också i går: ett bokat tåg som går över midnatt (eller står still till efter midnatt) ska
  // följas med sitt eget datum. Annars kunde dagens tåg med samma nummer svara i stället.
  // Kalenderdagen före (inte nu − 24 h, som blir två dagar bakåt natten efter sommartid).
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const askedOk = /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked >= yesterday && Date.parse(`${asked}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`) <= 31 * 86_400_000;
  // På natten (före 06) prövas gårdagens tåg först: ett nattåg eller ett sent tåg som rullar
  // efter midnatt är det man sitter på, inte kvällens tåg med samma nummer (buggpanelen).
  const night = swedishDateTime(nowIso).slice(11, 13) < '06';
  const dates = askedOk ? [asked] : [today];
  if (!askedOk || asked === today) {
    if (night) dates.unshift(yesterday);
    else if (!askedOk) dates.push(yesterday);
  }
  // Dagtid utan valt datum: dagens tåg som inte har gått får vänta på svaret för i går, så att
  // den som sitter på gårdagens nattåg (framme 07–10) ser sitt tåg (buggpanelen 21 dec 2026).
  let notYet = null;
  for (const date of dates) {
    let anns = [];
    try {
      anns = await trainRun(keys.trafikverket, number, date);
    } catch {
      return jsonResponse({ error: 'Kunde inte hämta tåget från Trafikverket just nu.' }, 502);
    }
    const journey = trainJourney(anns, nameOf, swedishDateTime(nowIso));
    if (journey.stops.length === 0) continue;
    // Stationernas läge, så att appen kan föreslå påstigning närmast där man är.
    const where = new Map((stations || []).filter((st) => Number.isFinite(st.lat)).map((st) => [st.signature, st]));
    for (const st of journey.stops) {
      const w = where.get(st.signature);
      if (w) {
        st.lat = w.lat;
        st.lon = w.lon;
      }
    }
    // Gårdagens tåg bara om det fortfarande är på väg: har gått från start men inte kommit fram.
    // Ett uttryckligen valt datum (Mitt tåg från i går) visas även när det har kommit fram.
    if (date !== today && date !== asked && journey.stops.every((st) => st.passed)) continue;
    // Gårdagens tåg som aldrig gick ska inte skymma dagens.
    if (date === yesterday && date !== asked && !journey.stops.some((st) => st.passed)) continue;
    if (!askedOk && !night && date === today && dates.includes(yesterday) && !journey.stops.some((st) => st.passed)) {
      notYet = { date, journey };
      continue;
    }
    // Tågets GPS-läge från Trafikverket (TrainPosition): karta och "står still" mellan stationer.
    // Ändrar aldrig vilka stationer som är passerade; tiderna gäller (backendpanelen runda 2).
    const underway = journey.stops.some((st) => st.passed) && !journey.stops.every((st) => st.passed);
    const gps = underway ? await trainGps(keys.trafikverket, number, journey.stops, context).catch(() => null) : null;
    return jsonResponse(
      { number, date, ...journey, ...(gps ? gps : {}), updatedAt: nowIso },
      200,
      { 'Cache-Control': 'public, max-age=30' }
    );
  }
  if (notYet) {
    return jsonResponse({ number, date: notYet.date, ...notYet.journey, updatedAt: nowIso }, 200, { 'Cache-Control': 'public, max-age=30' });
  }
  return jsonResponse({ error: askedOk && asked !== today ? `Hittade inget tåg ${number} den dagen.` : `Hittade inget tåg ${number} i dag.` }, 404);
}

/** Trängsel från ett GPS-läge som är äldre än så här visas inte: den kan gälla förra hållplatsen. */
const OCCUPANCY_MAX_AGE_S = 600;
/** Är fordonsläget [lat, lon, tid (s), trängsel] färskt nog? Utan tidsstämpel, eller med en tid långt fram (fel klocka), räknas det inte. */
function freshFix(fix, now = Date.now()) {
  const ts = Number(fix && fix[2]) || 0;
  return ts > 0 && Math.abs(now / 1000 - ts) <= OCCUPANCY_MAX_AGE_S;
}

/** Tågets senaste läge hos Trafikverket (TrainPosition 1.1), cachat 30 s per tågnummer. */
async function fetchTrainPosition(key, number, context) {
  const cacheKey = new Request(`https://cache.alltiditid.se/trafikverket/tagposition-v1/${number}`);
  const hit = await cacheGet(cacheKey);
  if (hit) {
    try {
      return await hit.json();
    } catch {
      // Hämta igen.
    }
  }
  if (await failedRecently('tv-tagposition')) return null;
  const query = `<QUERY objecttype="TrainPosition" namespace="järnväg.trafikinfo" schemaversion="1.1" limit="5" orderby="TimeStamp desc">
    <FILTER><AND><EQ name="Train.AdvertisedTrainNumber" value="${number}" /><GT name="TimeStamp" value="$dateadd(-0.00:10:00)" /></AND></FILTER>
    <INCLUDE>Position.WGS84</INCLUDE><INCLUDE>Speed</INCLUDE><INCLUDE>Bearing</INCLUDE><INCLUDE>TimeStamp</INCLUDE>
  </QUERY>`;
  const list = await trafikverketList(key, 'TrainPosition', query);
  if (!list) {
    await markFailed('tv-tagposition', context, 120);
    return null;
  }
  const p = list[0];
  const point = p ? wgsPoint(p.Position && p.Position.WGS84) : {};
  const fix = Number.isFinite(point.lat)
    ? { lat: point.lat, lon: point.lon, speed: Number.isFinite(Number(p.Speed)) ? Number(p.Speed) : null, at: Math.round(Date.parse(p.TimeStamp) / 1000) || 0 }
    : null;
  await cachePut(cacheKey, new Response(JSON.stringify(fix), { headers: { 'Cache-Control': 'max-age=30' } }), context);
  return fix;
}

/**
 * GPS för tågets resa: { gps, standing } eller null. Läget måste stämma med tiderna (högst en
 * station ifrån) och vara högst fem minuter gammalt; annars visas inget.
 */
export function trainGpsFrom(fix, stops, nowSeconds = Date.now() / 1000) {
  if (!fix || !fix.at || Math.abs(nowSeconds - fix.at) > 300) return null;
  const withPos = stops.filter((st) => Number.isFinite(st.lat));
  if (withPos.length < 2) return null;
  const loc = locateOnRoute(stops, fix.lat, fix.lon);
  if (!loc || loc.offRoute > 1500) return null;
  const byTime = stops.reduce((acc, st, i) => (st.passed ? i : acc), -1);
  if (Math.abs(loc.index - Math.max(byTime, 0)) > 1) return null;
  const between = loc.metersToNext > 400 && loc.fraction > 0.05;
  return {
    gps: { lat: fix.lat, lon: fix.lon, at: fix.at, after: Math.max(byTime, 0), fraction: Math.round(loc.fraction * 100) / 100, metersToNext: loc.metersToNext },
    // Står stilla ute på linjen (fart 0 mellan stationer): kortet säger det.
    ...(fix.speed === 0 && between ? { standing: true } : {}),
  };
}

async function trainGps(key, number, stops, context) {
  if (!key) return null;
  return trainGpsFrom(await fetchTrainPosition(key, number, context), stops);
}

/**
 * Operatörens kortnamn i GTFS Sweden 3 Realtime, ur namnet i tavlans data.
 * Okända operatörer får inget GPS-läge (läget räknas då ur tiderna som förut).
 */
const GTFS_OPERATORS = [
  // Namnet i datan är "AB SL Kundtjänst", inte bara "SL".
  [/(^|[^a-zåäö])sl([^a-zåäö]|$)|storstockholms/i, 'sl'],
  [/(^|[^a-zåäö])ul([^a-zåäö]|$)|upplands lokaltrafik/i, 'ul'],
  [/västtrafik/i, 'vt'],
  [/skånetrafiken/i, 'skane'],
  [/östgötatrafiken/i, 'otraf'],
  [/^jlt$|jönköpings länstrafik/i, 'jlt'],
  [/kronoberg/i, 'krono'],
  [/^klt$|kalmar länstrafik/i, 'klt'],
  [/blekingetrafiken/i, 'blekinge'],
  [/värmlandstrafik/i, 'varm'],
  [/örebro/i, 'orebro'],
  [/västmanland|^vl$/i, 'vastmanland'],
  [/dalatrafik/i, 'dt'],
  [/x-trafik/i, 'xt'],
  [/din tur/i, 'dintur'],
  [/gotland/i, 'gotland'],
  // FlixBus är det enda fjärrbussbolaget med GPS i Trafiklabs realtidsdata.
  [/flix\s*bus/i, 'flixbus'],
];
function gtfsOperator(agency) {
  const name = String(agency?.name || '').trim();
  const hit = GTFS_OPERATORS.find(([re]) => re.test(name));
  return hit ? hit[1] : '';
}

/** Nyckeln för GTFS Sweden 3 Realtime: det förväntade namnet, annars en hemlighet med GTFS i namnet. */
function gtfsKeyFrom(env) {
  const name =
    ['TRAFIKLAB_GTFS_RT_KEY', 'TRAFIKLAB_GTFS_REALTIME_KEY', 'GTFS_RT_KEY'].find((k) => env && env[k]) ||
    Object.keys(env || {}).find((k) => /GTFS/i.test(k) && typeof env[k] === 'string' && env[k]);
  return { name: name || '', value: name ? env[name] : '' };
}

/**
 * Driftstatus för de källor som inte går att prova utan nycklarna: svarar de, och med vad?
 * Inga hemligheter lämnas ut, bara om nyckeln finns, statuskoder och antal. Sparas två minuter.
 */
async function handleStatus(keys, context) {
  const cacheKey = new Request('https://cache.alltiditid.se/status-v2');
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;
  const out = { gtfs: { key: Boolean(keys.gtfsRt), keyName: gtfsKeyFrom(context.env).name }, ferries: {} };
  if (keys.gtfsRt) {
    try {
      const res = await upstreamFetch(
        `https://opendata.samtrafiken.se/gtfs-rt-sweden/sl/VehiclePositionsSweden.pb?key=${encodeURIComponent(keys.gtfsRt)}`
      );
      out.gtfs.status = res.status;
      const bytes = new Uint8Array(await res.arrayBuffer());
      out.gtfs.bytes = bytes.length;
      if (res.ok) {
        const ids = Object.keys(vehiclePositions(bytes));
        out.gtfs.vehicles = ids.length;
        out.gtfs.sampleTripIds = ids.slice(0, 3);
      } else {
        out.gtfs.message = new TextDecoder().decode(bytes.subarray(0, 200));
      }
    } catch (err) {
      out.gtfs.error = String(err && err.message ? err.message : err).slice(0, 200);
    }
  }
  if (keys.trafikverket) {
    try {
      const res = await upstreamFetch(TRAFIKVERKET_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/xml; charset=utf-8' },
        body: `<REQUEST><LOGIN authenticationkey="${keys.trafikverket}" /><QUERY objecttype="FerryRoute" schemaversion="1.2" limit="200" /></REQUEST>`,
      });
      out.ferries.status = res.status;
      const text = await res.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        // Inte JSON: visa början av svaret nedan.
      }
      const routes = data?.RESPONSE?.RESULT?.[0]?.FerryRoute;
      if (Array.isArray(routes)) {
        out.ferries.routes = routes.length;
        out.ferries.harbors = ferryHarbors(routes).length;
        out.ferries.firstRouteKeys = routes[0] ? Object.keys(routes[0]) : [];
        out.ferries.firstHarbor = routes[0]?.Harbor?.[0] || routes[0]?.Harbors?.[0] || null;
      } else {
        out.ferries.message = text.slice(0, 300);
      }
    } catch (err) {
      out.ferries.error = String(err && err.message ? err.message : err).slice(0, 200);
    }
  }
  const response = jsonResponse(out, 200, { 'Cache-Control': 'public, max-age=120' });
  await cachePut(cacheKey, response.clone(), context);
  return response;
}

/**
 * Silverkvoten (sedan 2026-12-09) är 2 000 000 anrop i månaden och 250 per minut. Dygnsgränserna
 * här, trängseln (5 000) och störningarna (2 000) blir 27 000 per dygn = 837 000 en månad med 31
 * dagar, under halva kvoten. Var 600 / 150 / 200 på Bronze.
 */
const GTFS_RT_DAILY_LIMIT = 20000;
/** Tavlans egen del av kvoten, för trängsel ombord. */
const GTFS_RT_BOARD_LIMIT = 5000;
/** Högst så många operatörer per tavla hämtar trängsel. */
const OCCUPANCY_MAX_OPERATORS = 2;
/** Så länge gäller en hämtad lista med positioner. Ett anrop per operatör och period, bara när någon tittar. */
const GTFS_RT_CACHE_SECONDS = 90;

/** Alla fordons positioner hos en operatör: { tur-id: [lat, lon, tid] }. Tomt om något går fel. */
async function operatorPositions(key, operator, context, budget = null) {
  const cacheKey = new Request(`https://cache.alltiditid.se/gtfs-rt/${operator}/positioner-v1`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Hämta om nedan
    }
  }
  // Från tavlan (budget satt): bara operatörer som skickar trängsel, och inom en egen, mindre dygnsgräns.
  const noOccKey = new Request(`https://cache.alltiditid.se/gtfs-rt/${operator}/utan-trangsel-v1`);
  if (budget) {
    if (await cacheGet(noOccKey)) return {};
    if (!(await allowCall(context && context.env, budget.name, budget.limit))) return {};
  } else if (!(await allowCall(context && context.env, 'gtfsrt', GTFS_RT_DAILY_LIMIT))) return {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  let positions = {};
  try {
    const res = await upstreamFetch(
      `https://opendata.samtrafiken.se/gtfs-rt-sweden/${operator}/VehiclePositionsSweden.pb?key=${encodeURIComponent(key)}`,
      { signal: controller.signal }
    );
    if (res.ok) positions = vehiclePositions(new Uint8Array(await res.arrayBuffer()));
  } catch {
    positions = {};
  } finally {
    clearTimeout(timer);
  }
  // Även ett tomt svar sparas, så att ett fel inte ger ett anrop per besökare.
  await cachePut(
    cacheKey,
    new Response(JSON.stringify(positions), { headers: { 'Cache-Control': `max-age=${GTFS_RT_CACHE_SECONDS}` } }),
    context
  );
  // Skickar operatören ingen trängsel hämtar tavlan inte dess positioner på sex timmar.
  const ids = Object.keys(positions);
  if (ids.length > 0 && !ids.some((id) => positions[id].length > 3)) {
    await cachePut(noOccKey, new Response('1', { headers: { 'Cache-Control': 'max-age=21600' } }), context);
  }
  return positions;
}

/** Tavlans del av kvoten för överhoppade hållplatser (TripUpdates), utanför SL och Västtrafik. */
const GTFS_RT_SKIP_LIMIT = 3000;
const SKIP_CACHE_SECONDS = 60;

/** Turer som hoppar över hållplatser hos en operatör: { tur-id: [stop_id] }. Tomt om något går fel. */
async function operatorSkips(key, operator, context) {
  const cacheKey = new Request(`https://cache.alltiditid.se/gtfs-rt/${operator}/hoppar-over-v1`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Hämta om nedan
    }
  }
  if (await failedRecently(`gtfsrt-turer-${operator}`)) return {};
  if (!(await allowCall(context && context.env, 'gtfsrt-turer', GTFS_RT_SKIP_LIMIT))) return {};
  let skips = {};
  try {
    const res = await upstreamFetch(
      `https://opendata.samtrafiken.se/gtfs-rt-sweden/${operator}/TripUpdatesSweden.pb?key=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) throw new Error(String(res.status));
    skips = skippedStops(new Uint8Array(await res.arrayBuffer()));
  } catch {
    await markFailed(`gtfsrt-turer-${operator}`, context, 300);
    return {};
  }
  await cachePut(cacheKey, new Response(JSON.stringify(skips), { headers: { 'Cache-Control': `max-age=${SKIP_CACHE_SECONDS}` } }), context);
  return skips;
}

/** Raden hoppar över just den här hållplatsen enligt TripUpdates. Ren funktion, testad. */
export function skipsThisStop(row, skips) {
  const list = row && row.tripId && skips ? skips[row.tripId] : null;
  if (!Array.isArray(list) || !row._stopPointId) return false;
  return list.some((id) => sameStopArea(id, row._stopPointId));
}

/**
 * En bussturs, tunnelbanetågs, spårvagns eller båts hela resa (Trafiklab Trips).
 * Svaret sparas en minut i Cloudflare: Trafiklab uppdaterar inte oftare än så,
 * och många som följer samma buss ska inte kosta ett anrop var.
 */
/**
 * action=findtrip&stopId=740…&at=2026-12-08T08:12&line=144: turen för en del i en sparad resa,
 * så att Min resa kan följa bussen eller T-banan live (lib/rideLive.mjs). Turens id ändras inte,
 * så svaret sparas en kvart. Ett anrop till tavlan per hållplats, linje och avgång.
 */
async function handleFindTrip(url, keys, context) {
  const stopId = String(url.searchParams.get('stopId') || '').trim();
  const at = String(url.searchParams.get('at') || '').trim();
  const line = String(url.searchParams.get('line') || '').trim().slice(0, 40);
  if (!/^\d{6,12}$/.test(stopId) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at) || !line) {
    return jsonResponse({ error: 'Ange hållplats, tid och linje.' }, 400);
  }
  if (!keys.realtime) return jsonResponse({ error: 'Realtid saknas just nu.' }, 503);
  const cacheKey = cacheKeyFor('hitta-tur', stopId, at, encodeURIComponent(line));
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;
  // Tavlan från fem minuter före, så att en tur som redan har gått också kommer med.
  const [d, t] = at.split('T');
  const [h, m] = t.split(':').map(Number);
  const from = Math.max(0, h * 60 + m - 5);
  const since = `${d}T${String(Math.floor(from / 60)).padStart(2, '0')}:${String(from % 60).padStart(2, '0')}`;
  let board;
  try {
    board = await realtimeBoard(keys.realtime, stopId, 'departures', since);
  } catch {
    return jsonResponse({ error: 'Kunde inte hämta tavlan just nu.' }, 502);
  }
  const hit = pickRideTrip(board.departures, at, line);
  if (!hit) return jsonResponse({ error: 'Hittade inte turen.' }, 404);
  const response = jsonResponse(hit, 200, { 'Cache-Control': 'public, max-age=900' });
  await cachePut(cacheKey, response.clone(), context);
  return response;
}

async function handleTrip(url, keys, context) {
  const id = String(url.searchParams.get('id') || '').trim();
  const date = String(url.searchParams.get('date') || '').trim();
  if (!/^[\w.:-]{1,64}$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return jsonResponse({ error: 'Ange en tur och ett datum.' }, 400);
  }
  if (!keys.realtime) return jsonResponse({ error: 'Turens resa saknas just nu.' }, 503);

  const cacheKey = new Request(`https://alltiditid.se/api/trafik?action=trip&id=${encodeURIComponent(id)}&date=${date}`, { method: 'GET' });
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  let data;
  try {
    const res = await upstreamFetch(
      `${REALTIME_BASE}/trips/${encodeURIComponent(id)}/${date}?key=${encodeURIComponent(keys.realtime)}`
    );
    if (res.status === 404) return jsonResponse({ error: 'Hittade inte turen.' }, 404);
    if (!res.ok) throw new Error(String(res.status));
    data = await res.json();
  } catch {
    return jsonResponse({ error: 'Kunde inte hämta turen från Trafiklab just nu.' }, 502);
  }
  const mode = classifyRealtimeMode(data.route || {}, data.agency);
  const nowIso = new Date().toISOString();
  const journey = tripJourney(data, swedishDateTime(nowIso), {
    lineName: buildLineName(data.route || {}, mode),
    trackLabel: (designation) => trackLabelFor(designation, mode),
    cleanName: (name) => cleanPlaceName(name) || name,
  });
  if (journey.stops.length === 0) return jsonResponse({ error: 'Hittade inte turen.' }, 404);

  // Fordonets GPS-läge, om operatören har det och turen är på väg. Får aldrig stoppa svaret.
  let located = journey;
  try {
    const operator = gtfsOperator(data.agency);
    const underway = journey.stops.some((st) => st.passed) && !journey.stops.every((st) => st.passed);
    if (keys.gtfsRt && operator && underway) {
      const positions = await operatorPositions(keys.gtfsRt, operator, context);
      const fix = positions[id];
      if (fix && freshFix(fix) && occupancyLevel(fix[3])) located = { ...located, occupancy: occupancyLevel(fix[3]) };
      if (fix) {
        located = applyGps(
          located,
          locateOnRoute(journey.stops, fix[0], fix[1]),
          { lat: fix[0], lon: fix[1], at: fix[2] },
          Math.floor(Date.now() / 1000)
        );
      }
    }
  } catch {
    located = journey;
  }
  const response = jsonResponse(
    { ...located, mode, agency: String(data.agency?.name || ''), updatedAt: nowIso },
    200,
    { 'Cache-Control': 'public, max-age=60' }
  );
  await cachePut(cacheKey, response.clone(), context);
  return response;
}

/** Minsta bytestid i minuter. Stora stationer har långa gångar mellan spåren. */
const BIG_STATIONS = /^(stockholm c|göteborg c|malmö c|uppsala c|norrköping c|linköping c|lund c|hässleholm c|nässjö c|hallsberg|katrineholm c|alvesta|örebro c|gävle c|arlanda c|södertälje syd|sundsvall c|karlstad c|jönköping c|helsingborg c)$/i;
function minTransfer(station) {
  return BIG_STATIONS.test(String(station || '').trim()) ? 7 : 4;
}

/**
 * Knutpunkter där ett byte ofta sker mellan hållplatser med olika namn hos Trafiklab:
 * fjärrtåg på Stockholm C, pendeltåg vid Stockholm City, T-bana vid T-Centralen och
 * Flygbussarna vid Cityterminalen. Bytet visar dem tillsammans (högst fyra id:n).
 */
const HUBS = {
  'stockholm c': { name: 'Stockholm C', ids: '740000001,740001617,740020749,740000622' },
  'stockholm city': { name: 'Stockholm C', ids: '740001617,740000001,740020749,740000622' },
  'stockholm odenplan': { name: 'Odenplan', ids: '740001618,740021013,740098559' },
  'göteborg c': { name: 'Göteborg C', ids: '740000002,740030117,740015585,740020483' },
  'arlanda c': { name: 'Arlanda C', ids: '740000556,740000492,740000708' },
};

/** "Linköping C" (Trafikverket) → "Linköping Centralstation" (Trafiklab). */
function trafiklabName(tvName) {
  return String(tvName || '').trim().replace(/\s+C$/i, ' Centralstation');
}

/**
 * action=connections&station=Linköping C&arrival=YYYY-MM-DDTHH:MM&train=532
 * Avgångar från bytesstationen efter tågets väntade ankomst, med marginal i minuter.
 */
async function handleConnections(url, keys, context) {
  const station = String(url.searchParams.get('station') || '').trim().slice(0, 80);
  const arrival = String(url.searchParams.get('arrival') || '');
  const train = String(url.searchParams.get('train') || '').replace(/\D/g, '');
  if (!station || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(arrival)) {
    return jsonResponse({ error: 'Station och ankomsttid behövs.' }, 400);
  }
  let stop = HUBS[station.toLowerCase()] ? { id: HUBS[station.toLowerCase()].ids, name: HUBS[station.toLowerCase()].name } : null;
  for (const q of stop ? [] : [trafiklabName(station), station]) {
    try {
      const hits = keys.realtime ? await realtimeSearch(keys.realtime, q) : await resrobotSearch(keys.resrobot, q);
      stop = hits.find((h) => !h.modes || h.modes.includes('Tåg')) || hits[0] || null;
    } catch {
      stop = null;
    }
    if (stop) break;
  }
  if (!stop) return jsonResponse({ error: `Hittade inte ${station}.` }, 404);

  const boardUrl = new URL(url.toString());
  boardUrl.search = '';
  boardUrl.searchParams.set('stopId', stop.id);
  boardUrl.searchParams.set('stopName', stop.name);
  boardUrl.searchParams.set('mode', 'all');
  boardUrl.searchParams.set('direction', 'departures');
  boardUrl.searchParams.set('time', arrival);
  const res = await handleBoard(boardUrl, keys, context);
  if (res.status !== 200) return res;
  const body = await res.json();
  const transfer = minTransfer(station);
  const arrMs = Date.parse(`${arrival}:00Z`);
  const departures = (body.departures || [])
    .filter((d) => !train || !String(d.line || '').endsWith(` ${train}`))
    .map((d) => {
      const depMs = Date.parse(`${d.expectedAt || ''}:00Z`);
      const margin = Number.isNaN(depMs) ? null : Math.round((depMs - arrMs) / 60000);
      return { ...d, margin };
    })
    .filter((d) => d.margin === null || d.margin >= -2)
    .slice(0, 40);
  // stops=1: hållplatserna efter bytet, så att man kan söka på ett mål längs linjen.
  const withStops = url.searchParams.get('stops') === '1' && Boolean(keys.realtime);
  if (withStops) await addStopsAfter(departures, station, keys, context);
  return jsonResponse(
    { station, stop, arrival, transfer, departures, ...(withStops ? { stops: true } : {}), updatedAt: new Date().toISOString() },
    200,
    { 'Cache-Control': 'public, max-age=30' }
  );
}

/** Så många linjer (linje + riktning) slås upp per byte. Resten matchas bara på slutstationen. */
const MAX_ROUTE_LOOKUPS = 24;
/** En linjes hållplatser ändras sällan under dagen: sparas sex timmar per station, linje och riktning. */
const ROUTE_STOPS_TTL_S = 6 * 3600;

/**
 * Sätter `stopsAfter` (hållplatserna efter bytesstationen) på avgångarna.
 * En tur slås upp per linje och riktning, och svaret delas av alla avgångar på den.
 */
async function addStopsAfter(departures, station, keys, context) {
  const groups = new Map();
  for (const d of departures) {
    if (!d.tripId || !d.tripDate) continue;
    const key = `${d.line}|${d.destination}`;
    if (!groups.has(key)) groups.set(key, d);
  }
  const lookups = [...groups.entries()].slice(0, MAX_ROUTE_LOOKUPS);
  const found = new Map(
    await Promise.all(lookups.map(async ([key, d]) => [key, await routeStopsAfter(d, station, keys, context)]))
  );
  for (const d of departures) {
    const names = found.get(`${d.line}|${d.destination}`);
    if (names && names.length) d.stopsAfter = names;
  }
}

async function routeStopsAfter(d, station, keys, context) {
  const cacheKey = new Request(
    `https://alltiditid.se/api/trafik?action=route-stops&station=${encodeURIComponent(station.toLowerCase())}&line=${encodeURIComponent(
      d.line
    )}&to=${encodeURIComponent(d.destination)}`,
    { method: 'GET' }
  );
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return (await cached.json()).stops || null;
    } catch {
      // Trasig post: slå upp turen igen.
    }
  }
  let names = null;
  try {
    const res = await upstreamFetch(
      `${REALTIME_BASE}/trips/${encodeURIComponent(d.tripId)}/${encodeURIComponent(d.tripDate)}?key=${encodeURIComponent(keys.realtime)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const journey = tripJourney(data, '', { cleanName: (name) => cleanPlaceName(name) || name });
    names = stopsAfter(journey, d.scheduledTime);
  } catch {
    return null;
  }
  if (names) {
    await cachePut(
      cacheKey,
      jsonResponse({ stops: names }, 200, { 'Cache-Control': `public, max-age=${ROUTE_STOPS_TTL_S}` }),
      context
    );
  }
  return names;
}

/** Lägger Trafikverkets uppgifter ovanpå en avgång (bara tåg, bara exakt matchning). */
function applyTrafikverket(departure, tvUpdates, trainNumberCandidates) {
  if (departure.transportMode !== 'train' && departure.transportMode !== 'commuter') {
    return departure;
  }
  let match = null;
  for (const num of trainNumberCandidates) {
    const key = `${String(num || '').trim()}|${departure._scheduledLocal}`;
    if (num && tvUpdates.has(key)) {
      match = tvUpdates.get(key);
      break;
    }
  }
  if (!match) return departure;

  const result = { ...departure };
  // Tågnumret som står på stationens skylt. Trafiklab ger Öresundstågen linjenummer (803, 805)
  // och tågnumret bara som technical_number; Trafikverket matchade på det (Nils 11 dec 2026).
  // Bara fjärr- och regionaltåg: pendeltåg (SL 43) behåller sitt linjenummer.
  if (departure.transportMode === 'train' && match.ident && /^\d{1,6}$/.test(match.ident) && String(departure.trainNumber || '') !== match.ident) {
    const old = String(departure.trainNumber || '').trim();
    result.trainNumber = match.ident;
    const line = String(departure.line || '');
    result.line = old && new RegExp(`\\b${old}$`).test(line) ? line.replace(new RegExp(`\\b${old}$`), match.ident) : `${line.replace(/\s+\d+$/, '') || 'Tåg'} ${match.ident}`;
  }
  if (match.end && departure.transportMode === 'train') result.destination = match.end;
  if (match.cancelled) {
    result.status = 'cancelled';
    result.newTime = '';
    result.delayMinutes = 0;
    result.estimatedTime = result.scheduledTime;
  } else if (
    match.hasRealtime &&
    departure.status !== 'cancelled' &&
    // Trafikverket utan egen prognos säger "i tid", men Trafiklab har en försening på minst
    // 3 min: den står kvar i stället för att suddas ut (backendpanelen runda 2).
    !(match.estimated === false && departure.hasRealtime && departure.status === 'delayed' && (departure.delayMinutes || 0) >= 3)
  ) {
    // Trafikverket är källan för tåg, så deras prognos vinner. En inställning från Trafiklab
    // skrivs inte över av en försening (buggpanelen).
    result.hasRealtime = true;
    result._offsetMin = match.offsetMinutes || 0;
    if (match.delayMinutes > 0) {
      result.status = 'delayed';
      result.newTime = match.newTime;
      result.delayMinutes = match.delayMinutes;
      result.estimatedTime = match.newTime;
    } else if (result.status !== 'cancelled') {
      result.status = 'on-time';
      result.newTime = '';
      result.delayMinutes = 0;
      result.estimatedTime = result.scheduledTime;
    }
  }
  if (match.track) {
    result.track = trackLabelFor(match.track, departure.transportMode);
    // Trafikverkets spår gäller; Trafiklabs tidtabellsspår säger då inget om ett byte.
    delete result.previousTrack;
  }
  // Ersättningsbuss med tågets nummer: inget spår, och raden säger att det är en buss.
  if (match.bus) {
    result.track = '';
    result.replacementBus = true;
  }
  if (match.deviation) {
    result.deviation = match.deviation;
    result._deviationFrom = 'Trafikverket';
  }
  if (match.prelim && result.status === 'delayed') result.prelim = true;
  // Tåget har inte gått fast tiden passerat (Nils 11 dec 2026: 1024 i Lund, ny tid 08:24,
  // försvann från tavlan 08:20): raden står kvar och säger "Inväntar avgång" tills
  // Trafikverket rapporterar att det gått, högst 30 min efter senaste väntade tid.
  if (!match.departed && !match.cancelled && result.status !== 'cancelled' && match.expectedLocal) {
    const nowLocal = swedishDateTime(new Date().toISOString());
    // Räkna mot den senaste väntade tiden: har Trafiklabs försening stått kvar (Trafikverket
    // utan prognos) gäller den, inte Trafikverkets ordinarie tid (veckosvepet 14 dec).
    const ownLocal = result.status === 'delayed' && result.delayMinutes > 0 ? addMinutesLocal(departure._scheduledLocal, result.delayMinutes) : '';
    const expectedLocal = ownLocal && ownLocal > match.expectedLocal ? ownLocal : match.expectedLocal;
    const over = minutesBetweenLocal(expectedLocal, nowLocal);
    // Utan egen prognos är Trafikverket ofta en minut eller två sen med "har gått": vänta 3 min.
    const minOver = match.estimated === false && result.status !== 'delayed' ? 3 : 1;
    if (over !== null && over >= minOver && over <= 30) {
      result.pending = true;
      const text = departure.directionType === 'arrivals' ? 'Inväntar ankomst' : 'Inväntar avgång';
      if (!/Inväntar (avgång|ankomst)|Ny tid saknas/.test(result.deviation || '')) {
        result.deviation = [text, result.deviation].filter(Boolean).join(' • ');
      }
    }
  }
  if (match.via && match.via.length && !(result.viaStops && result.viaStops.length)) result.viaStops = match.via;
  return result;
}

// ---------------------------------------------------------------------------
// Trafiklab Realtime APIs (förstahandskälla)
// ---------------------------------------------------------------------------

const REALTIME_MODE_LABELS = {
  subway: 'T-bana',
  tram: 'Spårvagn',
  bus: 'Buss',
  ferry: 'Båt',
  commuter: 'Pendeltåg',
  train: 'Tåg',
  other: 'Linje',
};

function classifyRealtimeMode(route, agency) {
  const mode = String(route?.transport_mode || '').toUpperCase();
  const agencyName = String(agency?.name || '').trim().toLowerCase();
  const code = Number(route?.transport_mode_code);
  const name = String(route?.name || '').toLowerCase();

  switch (mode) {
    case 'METRO':
      return 'subway';
    case 'TRAM':
      return name.includes('tunnelbana') ? 'subway' : 'tram';
    case 'BUS':
    case 'TAXI':
      return 'bus';
    case 'BOAT':
      return 'ferry';
    case 'TRAIN':
      if (
        code === 109 ||
        name.includes('pendel') ||
        name.includes('pågatåg') ||
        name.includes('öresundståg') ||
        name.includes('upptåget') ||
        name.includes('krösatåg') ||
        // SL:s pendeltåg heter ibland bara "SL" (t.ex. vid Stockholm City).
        name === 'sl' ||
        agencyName === 'sl'
      ) {
        return 'commuter';
      }
      return 'train';
    default:
      return 'other';
  }
}

function buildLineName(route, itemMode) {
  // "SL 43" säger inget; "Pendeltåg 43" gör det.
  // Skåne och Danmark: "Malmö - Veberöd - Sjöbo 8" blir "Buss 8", "Ø Kalmar - … - København 803" "Öresundståg 803".
  const rawName = shortLineName(String(route?.name || '').trim(), REALTIME_MODE_LABELS[itemMode]);
  const name = /^sl$/i.test(rawName) && REALTIME_MODE_LABELS[itemMode] ? REALTIME_MODE_LABELS[itemMode] : rawName;
  const designation = String(route?.designation || '').trim();
  if (name && designation) {
    return name.includes(designation) ? name : `${name} ${designation}`;
  }
  if (designation) return `${REALTIME_MODE_LABELS[itemMode] || 'Linje'} ${designation}`;
  return name || REALTIME_MODE_LABELS[itemMode] || 'Avgång';
}

/** Beställningstexten för en anropsstyrd tur, oavsett hur fältet är stavat. */
function advanceOrderText(call) {
  const a = call && (call.advance_order || call.advanceOrder);
  if (!a) return '';
  const text = typeof a === 'string' ? a : a.message || a.text || '';
  return String(text || (a === true ? 'Beställ i förväg' : '')).trim().slice(0, 160) || 'Beställ i förväg';
}

function alertsToText(alerts) {
  if (!Array.isArray(alerts)) return '';
  // Samma störning skriven på två sätt visas en gång.
  return uniqueAlerts(alerts.map((a) => ({ title: a?.title || a?.text || a?.header }))).slice(0, 2).join(' • ');
}

/** Gör om ett anrop från Realtime API till appens avgångsformat. */
function mapRealtimeCall(call, direction) {
  const route = call.route || {};
  const itemMode = classifyRealtimeMode(route, call.agency);
  const scheduledIso = String(call.scheduled || '');
  const realtimeIso = String(call.realtime || scheduledIso);
  const scheduledTime = extractClockTime(scheduledIso);
  const isCancelled = Boolean(call.canceled);
  const hasRealtime = Boolean(call.is_realtime);

  // Avvikelsen räknas på klockslagen (hela minuter), inte på `delay` i sekunder.
  // 18:32:40 → 18:38:10 är 330 s, men på tavlan står 18:32 → 18:38, alltså +6.
  const clockDiff = hasRealtime ? minutesBetweenLocal(scheduledIso, realtimeIso) : 0;
  const offsetMin = !isCancelled && clockDiff !== null ? clockDiff : 0;
  const delayMin = Math.max(0, offsetMin);
  const isDelayed = !isCancelled && delayMin > 0;
  const newTime = isDelayed ? extractClockTime(realtimeIso) : '';

  const trainNumber =
    itemMode === 'train' || itemMode === 'commuter'
      ? String(route.designation || '').trim()
      : '';

  const title =
    direction === 'arrivals'
      ? route.origin?.name || 'Okänd avgångsort'
      : route.direction || route.destination?.name || 'Okänd destination';

  const platform =
    call.realtime_platform?.designation || call.scheduled_platform?.designation || '';
  // Spåret/läget ändrat redan innan någon öppnade tavlan: realtid skiljer sig från tidtabellen.
  const plannedPlatform = String(call.scheduled_platform?.designation || '').trim();
  const realPlatform = String(call.realtime_platform?.designation || '').trim();
  const platformChanged = !isCancelled && plannedPlatform && realPlatform && plannedPlatform !== realPlatform;

  return {
    id: `${call.trip?.trip_id || scheduledIso}-${call.trip?.start_date || ''}-${scheduledTime}`,
    line: buildLineName(route, itemMode),
    trainNumber,
    // Turen, så att hela resan kan visas för buss, T-bana, spårvagn och båt.
    ...(call.trip?.trip_id && call.trip?.start_date
      ? { tripId: String(call.trip.trip_id), tripDate: String(call.trip.start_date).slice(0, 10) }
      : {}),
    operator: String(call.agency?.operator || call.agency?.name || 'Trafikoperatör').trim(),
    destination: cleanPlaceName(String(title)) || String(title),
    scheduledTime,
    newTime,
    estimatedTime: newTime || scheduledTime,
    delayMinutes: isDelayed ? delayMin : 0,
    status: isCancelled ? 'cancelled' : isDelayed ? 'delayed' : 'on-time',
    hasRealtime,
    track: trackLabelFor(platform, itemMode),
    ...(platformChanged ? { previousTrack: trackLabelFor(plannedPlatform, itemMode) } : {}),
    deviation: alertsToText(call.alerts),
    // Anropsstyrd tur: går bara om den beställs i förväg (Trafiklab advance_order).
    ...(advanceOrderText(call) ? { booking: advanceOrderText(call) } : {}),
    viaStops: [],
    directionType: direction,
    transportMode: itemMode,
    _trainCandidates: [route.designation, call.trip?.technical_number],
    _stopPointId: String(call.scheduled_platform?.id || call.stop?.id || ''),
    _agency: String(call.agency?.name || ''),
    _designation: String(route.designation || ''),
    _coords:
      call.stop && call.stop.lat != null && call.stop.lon != null
        ? { lat: Number(call.stop.lat), lon: Number(call.stop.lon) }
        : null,
    _scheduledLocal: scheduledIso.slice(0, 16),
    _offsetMin: offsetMin,
  };
}

/**
 * Retry-After i sekunder (tal eller HTTP-datum), mellan 30 s och 10 min; 60 s om den saknas.
 * Backendpanelen runda 2, punkt 17. Testad.
 */
export function retryAfterSeconds(value, nowMs = Date.now()) {
  const v = String(value || '').trim();
  let secs = 60;
  if (/^\d+$/.test(v)) secs = Number(v);
  else if (v && !Number.isNaN(Date.parse(v))) secs = Math.round((Date.parse(v) - nowMs) / 1000);
  return Math.min(600, Math.max(30, secs));
}

async function realtimeBoard(key, stopId, direction, at) {
  const kind = direction === 'arrivals' ? 'arrivals' : 'departures';
  // `at` ('YYYY-MM-DDTHH:MM', svensk tid): tavlan från den tiden i stället för nu.
  const when = at ? `/${encodeURIComponent(at)}` : '';
  const res = await upstreamFetch(
    `${REALTIME_BASE}/${kind}/${encodeURIComponent(stopId)}${when}?key=${encodeURIComponent(key)}`
  );
  if (res.status === 429) {
    // Trafiklab ber oss vänta: gör det, i stället för att fråga igen för varje besökare.
    await markFailed('trafiklab-realtime-429', null, retryAfterSeconds(res.headers?.get?.('retry-after')));
  }
  if (!res.ok) throw new Error(`Trafiklab Realtime svarade med status ${res.status}`);
  const data = await res.json();
  // Saknas listan helt har formatet ändrats: ett fel, inte en tom tavla (backendpanelen runda 2).
  if (!data || !Array.isArray(data[kind])) throw new Error(`Trafiklab Realtime: ${kind} saknas i svaret`);
  const calls = data[kind];
  const stopName =
    data.stops?.find((s) => String(s.id) === String(stopId))?.name ||
    calls.find((c) => c && c.stop && c.stop.name)?.stop.name ||
    data.stops?.[0]?.name ||
    '';
  // Hållplatsens läge, så att taxi- och cykelraden kan visas även när tavlan är tom.
  const stop = data.stops?.find((s) => String(s.id) === String(stopId)) || data.stops?.[0];
  const coords =
    stop && Number.isFinite(Number(stop.lat)) && Number.isFinite(Number(stop.lon)) && stop.lat != null && stop.lon != null
      ? { lat: Number(stop.lat), lon: Number(stop.lon) }
      : null;
  // Hållplatsens egna störningar (stops[].alerts), rubrik och text.
  const stopAlerts = uniqueAlerts(
    (Array.isArray(stop?.alerts) ? stop.alerts : []).map((a) => ({ title: [a?.title || a?.header, a?.text].filter(Boolean).join(': ') }))
  ).slice(0, 3);
  return {
    stopName,
    coords,
    ...(stopAlerts.length ? { stopAlerts } : {}),
    departures: calls.map((call) => mapRealtimeCall(call, direction)),
  };
}

async function realtimeSearch(key, q) {
  const res = await upstreamFetch(
    `${REALTIME_BASE}/stops/name/${encodeURIComponent(q)}?key=${encodeURIComponent(key)}`
  );
  if (!res.ok) throw new Error(`Trafiklab Realtime sökfel (status ${res.status})`);
  const data = await res.json();
  const groups = Array.isArray(data.stop_groups) ? data.stop_groups : [];
  const sorted = rankSearchHits(
    groups.filter((g) => g && g.id && (!Array.isArray(g.transport_modes) || g.transport_modes.length > 0)),
    q
  );
  return pickSearchHits(sorted, 8)
    .map((g) => {
      const out = { id: String(g.id), name: cleanPlaceName(String(g.name)) };
      const place = placeOfStopGroup(g);
      if (place) out.place = place;
      const modes = searchModes(g.transport_modes);
      if (modes.length) out.modes = modes;
      // Kajer och bryggor saknar ofta trafikslag i källan: säg att det är en båthållplats.
      else if (/\b(kaj|kajen|brygga|bryggan|färjeläge|färjeläget)$/i.test(out.name)) out.modes = ['Båt'];
      return out;
    });
}

const SEARCH_MODE_LABELS = {
  TRAIN: 'Tåg',
  METRO: 'T-bana',
  TRAM: 'Spårvagn',
  BUS: 'Buss',
  BOAT: 'Båt',
  FERRY: 'Båt',
  SHIP: 'Båt',
  TAXI: 'Anropsstyrd',
};

/** Trafikslagen på hållplatsen som korta ord i fast ordning: ["Tåg", "Buss"]. */
function searchModes(modes) {
  if (!Array.isArray(modes)) return [];
  const labels = [];
  for (const key of Object.keys(SEARCH_MODE_LABELS)) {
    const label = SEARCH_MODE_LABELS[key];
    if (modes.includes(key) && !labels.includes(label)) labels.push(label);
  }
  return labels;
}

/**
 * Orten, ur delhållplatsens namn: "Karlstad, Residenstorget" ger "Karlstad".
 * Trafiklab har inget eget fält för kommun eller ort.
 */
function placeOfStopGroup(group) {
  const child = Array.isArray(group.stops) ? group.stops.find((st) => st && st.name) : null;
  const name = child ? String(child.name) : '';
  const comma = name.indexOf(',');
  if (comma < 2 || comma > 40) return '';
  return cleanPlaceName(name.slice(0, comma));
}

// ---------------------------------------------------------------------------
// Västtrafik Planera Resa v4 (realtid i Västra Götaland, som Trafiklab saknar)
// ---------------------------------------------------------------------------

const VASTTRAFIK_TOKEN_URL = 'https://ext-api.vasttrafik.se/token';
const VASTTRAFIK_BASE = 'https://ext-api.vasttrafik.se/pr/v4';
/** Västtrafiks tavla: tidsfönster i minuter, avgångar per sida och högst antal sidor. */
const VASTTRAFIK_SPAN_MIN = 120;
const PART_CANCELLED_TEXT = 'Går inte hela vägen';
const VASTTRAFIK_PAGE = 100;
const VASTTRAFIK_MAX_PAGES = 3;

function isVasttrafikDeparture(d) {
  return /västtrafik|vasttrafik/i.test(String(d._agency || ''));
}

/** OAuth2-token (client credentials), cachad tills strax innan den går ut. */
async function getVasttrafikToken(key, secret, context, forceNew = false) {
  const cacheKey = new Request('https://cache.alltiditid.se/vasttrafik/token-v2');
  const cached = forceNew ? null : await cacheGet(cacheKey);
  if (cached) {
    try {
      const data = await cached.json();
      if (data.token) return data.token;
    } catch {
      // Hämta ny nedan
    }
  }

  const res = await upstreamFetch(VASTTRAFIK_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${key}:${secret}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`Västtrafik token ${res.status}`);
  const data = await res.json();
  if (!data.access_token) throw new Error('Västtrafik gav ingen token');

  const ttl = Math.max(60, (Number(data.expires_in) || 3600) - 300);
  await cachePut(
    cacheKey,
    new Response(JSON.stringify({ token: data.access_token }), {
      headers: { 'Cache-Control': `max-age=${ttl}` },
    }),
    context
  );
  return data.access_token;
}

function distanceMeters(lat1, lon1, lat2, lon2) {
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Tar bort "Göteborg " och liknande prefix som Trafiklab har men inte Västtrafik. */
function vasttrafikSearchName(name) {
  return String(name || '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^(göteborg|gbg)\s+/i, '')
    .replace(/\s+(t-bana|spårv|buss|station)$/i, '')
    .trim();
}

/**
 * Hittar Västtrafiks hållplatsområde (gid) för en hållplats.
 * Väljer den träff som ligger närmast Trafiklabs koordinater, om de finns.
 * Cachas ett dygn per Trafiklab-id.
 */
async function findVasttrafikStopArea(auth, stopId, names, coords, context, diag = {}) {
  const cacheKey = new Request(
    `https://cache.alltiditid.se/vasttrafik/stoparea-v3/${encodeURIComponent(stopId)}`
  );
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      const data = await cached.json();
      if (data.gid !== undefined) return data.gid;
    } catch {
      // Slå upp nedan
    }
  }

  let best = null;
  for (const rawName of names) {
    const q = vasttrafikSearchName(rawName);
    if (q.length < 2) continue;
    const res = await auth.fetch(
      `${VASTTRAFIK_BASE}/locations/by-text?q=${encodeURIComponent(q)}&types=stoparea&limit=10`
    );
    diag.search = diag.search || [];
    const searchInfo = { q, status: res.status };
    diag.search.push(searchInfo);
    if (!res.ok) continue;
    const data = await res.json();
    const all = Array.isArray(data.results) ? data.results : [];
    const areas = all.filter(
      (r) => r && r.gid && (!r.locationType || String(r.locationType).toLowerCase() === 'stoparea')
    );
    searchInfo.results = all.length;
    searchInfo.stopAreas = areas.length;
    if (all[0]) {
      searchInfo.first = { name: all[0].name, type: all[0].locationType, keys: Object.keys(all[0]).slice(0, 12) };
    }
    if (areas.length === 0) continue;

    let anyCoords = false;
    if (coords) {
      for (const area of areas) {
        const lat = Number(area.latitude ?? area.lat);
        const lon = Number(area.longitude ?? area.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        anyCoords = true;
        const dist = distanceMeters(coords.lat, coords.lon, lat, lon);
        if (dist <= 1500 && (!best || dist < best.dist)) best = { gid: String(area.gid), dist };
      }
    }
    // Saknar svaret koordinater, eller ligger ingen träff nära: ta första träffen
    // (Västtrafik sorterar på relevans).
    if (best) searchInfo.distance = Math.round(best.dist);
    if (!best) {
      searchInfo.fallback = anyCoords ? 'ingen nära, tog första' : 'inga koordinater, tog första';
      best = { gid: String(areas[0].gid), dist: 0 };
    }
    if (best) break;
  }

  const gid = best ? best.gid : '';
  await cachePut(
    cacheKey,
    new Response(JSON.stringify({ gid }), {
      headers: { 'Cache-Control': `max-age=${gid ? 24 * 60 * 60 : 5 * 60}` },
    }),
    context
  );
  return gid;
}

/**
 * Hämtar Västtrafiks tavla och returnerar en karta
 * `${linjebeteckning}|${ordinarie tid YYYY-MM-DDTHH:MM}` -> realtidsuppgifter.
 */
async function fetchVasttrafikUpdates(keys, stopId, names, coords, direction, context, diag = {}) {
  const updates = new Map();
  diag.step = 'token';
  // Token från Västtrafik bär med sig applikationens prenumerationer. Svarar
  // API:et 401/403 hämtas en ny token en gång (t.ex. efter ny prenumeration).
  let token = await getVasttrafikToken(keys.vasttrafikKey, keys.vasttrafikSecret, context);
  let renewed = false;
  const auth = {
    async fetch(url) {
      let res = await upstreamFetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if ((res.status === 401 || res.status === 403) && !renewed) {
        renewed = true;
        diag.tokenRenewed = true;
        token = await getVasttrafikToken(keys.vasttrafikKey, keys.vasttrafikSecret, context, true);
        res = await upstreamFetch(url, { headers: { Authorization: `Bearer ${token}` } });
      }
      return res;
    },
  };
  diag.step = 'hållplats';
  const gid = await findVasttrafikStopArea(auth, stopId, names, coords, context, diag);
  diag.stopArea = gid || null;
  if (!gid) {
    diag.status = 'ingen hållplats hittad';
    return updates;
  }
  diag.step = 'tavla';

  const kind = direction === 'arrivals' ? 'arrivals' : 'departures';
  const baseUrl = `${VASTTRAFIK_BASE}/stop-areas/${encodeURIComponent(gid)}/${kind}?timeSpanInMinutes=${VASTTRAFIK_SPAN_MIN}`;
  let res = await auth.fetch(`${baseUrl}&limit=${VASTTRAFIK_PAGE}`);
  let paged = true;
  if (res.status === 400) {
    res = await auth.fetch(baseUrl);
    paged = false;
  }
  diag.boardStatus = res.status;
  if (!res.ok) throw new Error(`Västtrafik ${kind} ${res.status}`);
  const data = await res.json();
  const results = Array.isArray(data.results) ? [...data.results] : [];
  // Stora hållplatser har fler avgångar än en sida: hämta nästa sidor (högst VASTTRAFIK_MAX_PAGES).
  for (let page = 1; paged && page < VASTTRAFIK_MAX_PAGES && results.length === page * VASTTRAFIK_PAGE; page++) {
    const next = await auth.fetch(`${baseUrl}&limit=${VASTTRAFIK_PAGE}&offset=${page * VASTTRAFIK_PAGE}`);
    if (!next.ok) break;
    const more = await next.json().catch(() => null);
    const list = more && Array.isArray(more.results) ? more.results : [];
    if (list.length === 0) break;
    results.push(...list);
  }
  diag.results = results.length;
  diag.withEstimate = results.filter((r) => r && r.estimatedTime).length;
  diag.status = 'ok';

  for (const item of results) {
    const line = item.serviceJourney?.line || {};
    const planned = item.plannedTime;
    if (!planned) continue;
    const plannedLocal = swedishDateTime(planned);
    const estimated = item.estimatedTime || '';
    const platformRaw = item.stopPoint?.platform;
    const platform =
      platformRaw && typeof platformRaw === 'object' ? platformRaw.name : platformRaw;

    const update = {
      hasRealtime: Boolean(estimated),
      estimated,
      planned,
      cancelled: Boolean(item.isCancelled),
      partCancelled: !item.isCancelled && Boolean(item.isPartCancelled),
      platform: String(platform || '').trim(),
      // Beläggning (Planera Resa v4 occupancy.level: low/medium/high), om Västtrafik har den.
      occupancy: vtOccupancy(item.occupancy),
    };
    const designations = new Set(
      [line.shortName, line.designation, line.name]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean)
    );
    for (const des of designations) {
      const key = `${des}|${plannedLocal}`;
      // Samma linje åt två håll samma minut: oklart vilken som är vilken, så ingen av dem
      // får Västtrafiks prognos eller inställning (buggpanelen).
      const prev = updates.get(key);
      // Tre turer med samma nyckel: den tredje får inte ta över efter att två krockat.
      updates.set(key, updates.has(key) && prev !== update ? false : update);
    }
  }
  return updates;
}

/** Västtrafiks occupancy ({ level: 'low' | 'medium' | 'high' } eller en sträng) → trängselnivå. */
export function vtOccupancy(occ) {
  const level = String((occ && typeof occ === 'object' ? occ.level : occ) || '').toLowerCase();
  if (level === 'low') return 'seats';
  if (level === 'medium') return 'few';
  if (level === 'high' || level === 'veryhigh' || level === 'full') return 'full';
  return '';
}

/** Lägger Västtrafiks realtid ovanpå en avgång från Trafiklab. */
function applyVasttrafik(departure, vtUpdates) {
  if (!vtUpdates || vtUpdates.size === 0 || !isVasttrafikDeparture(departure)) return departure;
  const des = String(departure._designation || '').trim().toLowerCase();
  const match = des ? vtUpdates.get(`${des}|${departure._scheduledLocal}`) : null;
  if (!match) return departure;
  if (match.occupancy && !departure.occupancy) departure = { ...departure, occupancy: match.occupancy };
  // Har Trafiklab redan realtid behålls deras tider, men "går inte hela vägen" läggs till.
  if (departure.hasRealtime) {
    if (!match.partCancelled || departure.status === 'cancelled') return departure;
    return {
      ...departure,
      deviation: [PART_CANCELLED_TEXT, departure.deviation].filter(Boolean).join(' • '),
    };
  }

  const result = { ...departure };
  if (match.platform && !result.track) result.track = trackLabelFor(match.platform, departure.transportMode);
  if (match.partCancelled) {
    // Turen går, men inte hela vägen. Skrivs först i avvikelsen så att den syns på raden.
    result.deviation = [PART_CANCELLED_TEXT, result.deviation].filter(Boolean).join(' • ');
  }

  if (match.cancelled) {
    result.status = 'cancelled';
    result.hasRealtime = true;
    result.newTime = '';
    result.delayMinutes = 0;
    result.estimatedTime = result.scheduledTime;
    return result;
  }
  if (!match.hasRealtime) return result;

  result.hasRealtime = true;
  const delayMin =
    minutesBetweenLocal(swedishDateTime(match.planned), swedishDateTime(match.estimated)) || 0;
  result._offsetMin = delayMin;
  if (delayMin > 0) {
    result.status = 'delayed';
    result.newTime = swedishClock(match.estimated);
    result.delayMinutes = delayMin;
    result.estimatedTime = result.newTime;
  } else {
    result.status = 'on-time';
    result.newTime = '';
    result.delayMinutes = 0;
    result.estimatedTime = result.scheduledTime;
  }
  return result;
}

// ---------------------------------------------------------------------------
// ResRobot (reserv om Realtime-nyckeln saknas eller API:et inte svarar)
// ---------------------------------------------------------------------------

function mapResrobotItem(item, direction) {
  const prod = Array.isArray(item.Product) ? item.Product[0] : item.Product || {};
  const itemMode = classifyTransportMode(String(prod.catCode || ''), String(prod.catOutL || prod.catOut || ''));

  const scheduledTime = String(item.time || '').slice(0, 5);
  const rtTimeRaw = String(item.rtTime || '').slice(0, 5);
  const hasRealtime = Boolean(rtTimeRaw);
  const rawDiff = hasRealtime
    ? getDelayMinutes(scheduledTime, rtTimeRaw, item.date, item.rtDate)
    : null;

  const isCancelled = Boolean(item.cancelled);
  const isDelayed = !isCancelled && rawDiff !== null && rawDiff > 0;
  const newTime = isDelayed ? rtTimeRaw : '';

  const trainNumber = String(prod.num || prod.displayNumber || '').trim();
  const lineName = String(prod.name || prod.line || trainNumber || 'Avgång').trim();

  const stopsRaw = item.Stops?.Stop;
  const viaStops = Array.isArray(stopsRaw)
    ? stopsRaw.map((s) => (s && s.name ? cleanPlaceName(String(s.name)) : '')).filter(Boolean)
    : [];

  const rawTitle =
    direction === 'arrivals'
      ? String(item.origin || 'Okänd avgångsort')
      : String(item.direction || 'Okänd destination');

  return {
    id: `${item.date || ''}-${scheduledTime}-${trainNumber || lineName}`,
    line: trainNumber && !lineName.includes(trainNumber) ? `${lineName} (${trainNumber})` : lineName,
    trainNumber,
    operator: String(prod.operator || prod.operatorInfo?.name || 'Trafikoperatör').trim(),
    destination: cleanPlaceName(rawTitle) || rawTitle,
    scheduledTime,
    newTime,
    estimatedTime: newTime || scheduledTime,
    delayMinutes: isDelayed ? rawDiff : 0,
    status: isCancelled ? 'cancelled' : isDelayed ? 'delayed' : 'on-time',
    hasRealtime,
    track: trackLabelFor(item.rtTrack || item.track, itemMode),
    deviation: '',
    viaStops,
    directionType: direction,
    transportMode: itemMode,
    _trainCandidates: [trainNumber],
    _coords:
      item.lat != null && item.lon != null && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon))
        ? { lat: Number(item.lat), lon: Number(item.lon) }
        : null,
    _scheduledLocal: `${item.date || ''}T${scheduledTime}`,
    _offsetMin: !isCancelled && rawDiff !== null ? rawDiff : 0,
  };
}

async function resrobotBoard(key, stopId, direction, duration = 120, at = '') {
  const endpoint = direction === 'arrivals' ? 'arrivalBoard' : 'departureBoard';
  // Vald tid (time=): ResRobot får samma tid, annars visades avgångarna just nu som om de gick
  // då (veckosvepet 14 dec).
  const when = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at) ? `&date=${at.slice(0, 10)}&time=${at.slice(11, 16)}` : '';
  const res = await upstreamFetch(
    `${RESROBOT_BASE}/${endpoint}?id=${encodeURIComponent(stopId)}&duration=${duration}${when}&passlist=1&format=json&accessId=${encodeURIComponent(key)}`
  );
  if (!res.ok) throw new Error(`Trafiklab svarade med status ${res.status}`);
  const data = await res.json();
  const rawList = direction === 'arrivals' ? data.Arrival : data.Departure;
  return {
    stopName: '',
    departures: (Array.isArray(rawList) ? rawList : []).map((item) =>
      mapResrobotItem(item, direction)
    ),
  };
}

async function resrobotSearch(key, q) {
  const res = await upstreamFetch(
    `${RESROBOT_BASE}/location.name?input=${encodeURIComponent(q)}&format=json&accessId=${encodeURIComponent(key)}`
  );
  if (!res.ok) throw new Error(`Trafiklab sökfel (status ${res.status})`);
  const data = await res.json();
  const rawStops = Array.isArray(data.stopLocationOrCoordLocation)
    ? data.stopLocationOrCoordLocation
    : [];
  return rawStops
    .filter((item) => item && item.StopLocation)
    .slice(0, 8)
    .map((item) => ({
      id: String(item.StopLocation.extId),
      name: cleanPlaceName(String(item.StopLocation.name)),
    }));
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

/** Trafikverkets färjelägen (vägfärjor), cachade ett dygn. Tom lista om något går fel. */
async function fetchFerryHarbors(trafikverketKey, context) {
  if (!trafikverketKey) return [];
  const cacheKey = new Request('https://cache.alltiditid.se/trafikverket/farjelagen-v1');
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Läs om nedan
    }
  }
  const xmlBody = `<REQUEST>
  <LOGIN authenticationkey="${trafikverketKey}" />
  <QUERY objecttype="FerryRoute" schemaversion="1.2" limit="200" />
</REQUEST>`;
  try {
    const res = await upstreamFetch(TRAFIKVERKET_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body: xmlBody,
    });
    if (!res.ok) return [];
    const data = await res.json();
    const harbors = ferryHarbors(data?.RESPONSE?.RESULT?.[0]?.FerryRoute || []);
    if (harbors.length > 0) {
      await cachePut(
        cacheKey,
        new Response(JSON.stringify(harbors), { headers: { 'Cache-Control': `max-age=${STATION_LIST_CACHE_SECONDS}` } }),
        context
      );
    }
    return harbors;
  } catch {
    return [];
  }
}

/** Sökträffarna plus vägfärjornas färjelägen. Färjorna får aldrig stoppa sökningen. */
async function withFerryHits(stops, q, keys, context) {
  // Utlandsfärjornas hamnar i Finland och på Åland (Digitraffic) behöver ingen nyckel.
  // Utlandsfärjornas svenska hamnar (rederiernas tidtabeller) före de finska.
  const sea = [...searchSwedishPorts(q, 2), ...searchSeaPorts(q, 2)];
  // Fjärrbussbolagen ("Flixbus", "Bus4You"): deras största hållplatser först.
  const coach = searchCoachOperators(q);
  const first = coach.length ? [...coach, ...stops.filter((s) => !coach.some((c) => c.id === s.id))] : stops;
  try {
    const hits = searchFerryHarbors(await fetchFerryHarbors(keys.trafikverket, context), q, 2);
    const all = [...hits, ...sea];
    return all.length ? [...first, ...all] : first;
  } catch {
    return sea.length ? [...first, ...sea] : first;
  }
}

/** Digitraffic ber om en Digitraffic-User-rubrik och kräver gzip. Svaren cachas hos dem ungefär en minut. */
const DIGITRAFFIC_HEADERS = { 'Digitraffic-User': 'alltiditid.se/1.0', 'Accept-Encoding': 'gzip', Accept: 'application/json' };
const SEA_CACHE_SECONDS = 120;
const SEA_STALE_SECONDS = 6 * 60 * 60;

/**
 * Anlöpen för en finsk hamn: v2 (visits) först, eftersom Digitraffic slutar uppdatera
 * v1 vid årsskiftet 2026/2027. v1 bara som reserv om v2 felar eller saknar färska anlöp.
 */
async function fetchPortCalls(locode) {
  const isFresh = (data) => normalizeCalls(data).some((c) => Date.parse(c.etd || c.eta) > Date.now() - 6 * 60 * 60 * 1000);
  let v2 = null;
  let v2Error = null;
  try {
    const res = await upstreamFetch(`${DIGITRAFFIC_VISITS}?portOfCall=${locode}`, { headers: DIGITRAFFIC_HEADERS, signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      v2 = await res.json();
      if (isFresh(v2)) return v2;
    } else v2Error = new Error(String(res.status));
  } catch (err) {
    v2Error = err;
  }
  try {
    const res = await upstreamFetch(`${DIGITRAFFIC_PORT_CALLS}?locode=${locode}`, { headers: DIGITRAFFIC_HEADERS, signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const data = await res.json();
      if (isFresh(data) || !v2) return data;
    }
  } catch {
    // v1 är bara reserv.
  }
  if (v2) return v2;
  throw v2Error || new Error('Digitraffic svarade inte');
}

/** Tavlan för en hamn i Finland eller på Åland (id "uf:<LOCODE>"), från Digitraffic. */
async function handleSeaBoard(url, context) {
  const port = seaPortByLocode(String(url.searchParams.get('stopId') || '').slice(SEA_PREFIX.length));
  const direction = url.searchParams.get('direction') === 'arrivals' ? 'arrivals' : 'departures';
  const mode = url.searchParams.get('mode') || 'all';
  if (!port) return jsonResponse({ error: 'Okänd hamn.' }, 400);
  if (mode !== 'all' && mode !== 'ferry') {
    return jsonResponse({ departures: [], source: 'digitraffic' }, 200, { 'Cache-Control': 'public, max-age=60' });
  }
  const freshKey = cacheKeyFor('farja-utland', port.locode, direction);
  const staleKey = cacheKeyFor('farja-utland-sparad', port.locode, direction);
  const fresh = await cacheGet(freshKey);
  if (fresh) return fresh;
  let data;
  try {
    data = await fetchPortCalls(port.locode);
  } catch {
    return staleOr(staleKey, { error: 'Kunde inte hämta färjorna från Digitraffic just nu.' }, 502);
  }
  const body = { departures: seaBoard(data, port.locode, direction, Date.now(), swedishDateTime), source: 'digitraffic' };
  const response = jsonResponse(body, 200, { 'Cache-Control': `public, max-age=${SEA_CACHE_SECONDS}` });
  await cachePut(freshKey, response.clone(), context);
  await cachePut(staleKey, jsonResponse(body, 200, { 'Cache-Control': `public, max-age=${SEA_STALE_SECONDS}` }), context);
  return response;
}

/**
 * Tavlan för en svensk utlandsfärjehamn (id "sf:<HAMN>"): rederiernas tidtabell, och förseningen
 * från Digitraffic när fartyget lämnat Finland eller Åland. Utan Digitraffic visas tidtabellen.
 */
async function handleSwedishFerryBoard(url, context) {
  const port = swedishPortByCode(String(url.searchParams.get('stopId') || '').slice(SWEDISH_PORT_PREFIX.length));
  const direction = url.searchParams.get('direction') === 'arrivals' ? 'arrivals' : 'departures';
  const mode = url.searchParams.get('mode') || 'all';
  if (!port) return jsonResponse({ error: 'Okänd hamn.' }, 400);
  if (mode !== 'all' && mode !== 'ferry') {
    return jsonResponse({ departures: [], source: 'rederierna' }, 200, { 'Cache-Control': 'public, max-age=60' });
  }
  const freshKey = cacheKeyFor('farja-sverige', port.code, direction);
  const fresh = await cacheGet(freshKey);
  if (fresh) return fresh;
  const results = await Promise.all(realtimeLocodes(port.code).map((locode) => fetchPortCalls(locode).then(normalizeCalls).catch(() => [])));
  const calls = results.flat();
  const body = { departures: swedishFerryBoard(port.code, direction, Date.now(), swedishDateTime, calls), source: 'rederierna' };
  const response = jsonResponse(body, 200, { 'Cache-Control': `public, max-age=${SEA_CACHE_SECONDS}` });
  await cachePut(freshKey, response.clone(), context);
  return response;
}

/** Tavlan för ett färjeläge (id "fv:<hamn>"): avgångarna de närmaste timmarna. */
async function handleFerryBoard(url, keys) {
  const harborId = String(url.searchParams.get('stopId') || '').slice(FERRY_PREFIX.length);
  const direction = url.searchParams.get('direction') === 'arrivals' ? 'arrivals' : 'departures';
  const mode = url.searchParams.get('mode') || 'all';
  if (!/^\d{1,9}$/.test(harborId)) return jsonResponse({ error: 'Okänt färjeläge.' }, 400);
  if (!keys.trafikverket) return jsonResponse({ error: 'Färjetiderna saknas just nu.' }, 503);
  // Trafikverket anger avgångar per hamn, inte ankomster.
  if (direction === 'arrivals' || (mode !== 'all' && mode !== 'ferry')) {
    return jsonResponse({ departures: [], source: 'trafikverket-farja' }, 200, { 'Cache-Control': 'public, max-age=60' });
  }
  const now = Date.now();
  const fromIso = new Date(now - 2 * 60 * 1000).toISOString();
  const toIso = new Date(now + 6 * 60 * 60 * 1000).toISOString();
  const xmlBody = `<REQUEST>
  <LOGIN authenticationkey="${keys.trafikverket}" />
  <QUERY objecttype="FerryAnnouncement" schemaversion="1.2" limit="40" orderby="DepartureTime">
    <FILTER>
      <AND>
        <EQ name="FromHarbor.Id" value="${harborId}" />
        <GT name="DepartureTime" value="${fromIso}" />
        <LT name="DepartureTime" value="${toIso}" />
      </AND>
    </FILTER>
  </QUERY>
</REQUEST>`;
  let anns;
  try {
    const res = await upstreamFetch(TRAFIKVERKET_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body: xmlBody,
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    anns = data?.RESPONSE?.RESULT?.[0]?.FerryAnnouncement || [];
  } catch {
    return jsonResponse({ error: 'Kunde inte hämta färjetiderna från Trafikverket just nu.' }, 502);
  }
  const ferry = ferryBoard(anns, swedishDateTime);
  return jsonResponse(
    {
      departures: ferry.departures,
      ...(ferry.disruptions.length ? { disruptions: ferry.disruptions } : {}),
      source: 'trafikverket-farja',
    },
    200,
    { 'Cache-Control': 'public, max-age=60' }
  );
}

async function handleSearch(url, keys, context) {
  const q = (url.searchParams.get('q') || '').trim();
  if (q.length < 2) return jsonResponse({ stops: [] });
  // Norska och danska former ("Lund stasjon") och "<ort> station" söks som orten, så att
  // knutpunkten kommer först. Bara hela ord byts, och utan träff söks det som skrevs.
  // Ortnamn utan prickar ("malmo", "goteborg") får dem tillbaka, så att Malmö kommer före Malmön färjeläge.
  const sv = await withDiacritics(swedishForms(q), context && context.env);
  const base = stationBase(sv);
  if (base || sv !== q) {
    const better = await searchStops(base || sv, keys, context);
    const hits = better.status === 200 ? await better.json().catch(() => null) : null;
    if (hits && Array.isArray(hits.stops) && hits.stops.length) {
      return jsonResponse({ stops: hits.stops, ...(sv !== q ? { corrected: sv } : {}) });
    }
  }
  const first = await searchStops(q, keys, context);
  // Inga träffar: kanske felstavat ("frungen", "hgrstn"). Rätta mot namnlistan och sök igen.
  if (first.status === 200 && q.length >= 4) {
    const body = await first.clone().json().catch(() => null);
    if (body && Array.isArray(body.stops) && body.stops.length === 0) {
      const fix = await spellFix(q, context && context.env);
      if (fix) {
        const again = await searchStops(fix.text, keys, context);
        const more = again.status === 200 ? await again.json().catch(() => null) : null;
        if (more && Array.isArray(more.stops) && more.stops.length) return jsonResponse({ stops: more.stops, corrected: fix.text });
      }
    }
  }
  return first;
}

async function searchStops(q, keys, context) {
  const swedish = searchSwedishStops(q, keys, context);
  const nordic = nordicHits(q, context).catch(() => []);
  const [res, extra] = await Promise.all([swedish, nordic]);
  if (!extra.length || res.status !== 200) return res;
  const body = await res.json().catch(() => null);
  if (!body || !Array.isArray(body.stops)) return jsonResponse(body || { stops: [] }, res.status);
  // Utlandets hållplatser efter de svenska, utan dubbletter.
  return jsonResponse({ ...body, stops: [...body.stops, ...extra.filter((e) => !body.stops.some((s) => s.id === e.id))] });
}

async function searchSwedishStops(q, keys, context) {

  if (keys.realtime) {
    try {
      return jsonResponse({ stops: await withFerryHits(await realtimeSearch(keys.realtime, q), q, keys, context) });
    } catch {
      // Prova ResRobot nedan
    }
  }
  if (keys.resrobot) {
    try {
      return jsonResponse({ stops: await withFerryHits(await resrobotSearch(keys.resrobot, q), q, keys, context) });
    } catch (err) {
      return jsonResponse({ error: 'Kunde inte söka hållplatser just nu.' }, 502);
    }
  }
  return jsonResponse({ error: 'Kunde inte söka hållplatser just nu.' }, 502);
}

/** "GÖTEBORG" -> "Göteborg" (ResRobot skriver vissa samlingshållplatser med versaler). */
function tidyStopName(name) {
  const clean = cleanPlaceName(String(name || ''));
  if (clean && clean === clean.toUpperCase()) {
    return clean.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, pre, ch) => pre + ch.toUpperCase());
  }
  return clean;
}

/**
 * Hållplatser nära en position (ResRobot Nearby stops).
 * Koordinaterna avrundas till tre decimaler (cirka 100 m) innan de skickas
 * vidare eller används som cachenyckel, och sparas inte.
 */
/** Reseplaneraren får högst så här många ResRobot-anrop per dygn (sökning + resa räknas var för sig). */
// Silver-nyckeln (sedan 2026-11-27) ger 200 000 anrop i månaden, cirka 6 600 om dagen, och delas med
// Nära mig, sökreserven och tidtabellsreserven: 3 500 här lämnar plats åt dem.
const PLAN_CALLS_PER_DAY = 3500;

const inSweden = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) && lat >= 55 && lat <= 69.2 && lon >= 10.5 && lon <= 24.3;

// ---------------------------------------------------------------------------
// Platser: hotell, arenor, sjukhus och adresser (inte bara hållplatser)
// ---------------------------------------------------------------------------

/** Högst så många platsuppslag om dygnet (Geoapify Free ger 3 000; Photon ber om måttlig användning). */
const PLACES_CALLS_PER_DAY = 2500;
const PHOTON_DEFAULT = 'https://photon.komoot.io';
const SWEDEN_BBOX = '10.5,55,24.3,69.2';

/**
 * Namngivna platser och adresser för det man skrev, från OpenStreetMap.
 * Geoapify om GEOAPIFY_KEY finns (Free-planen tillåter kommersiell användning med
 * attribution), annars Photon (PHOTON_URL, standard photon.komoot.io).
 * Svaret cachas en vecka per sökning, så att samma ord inte kostar fler anrop.
 * bias: en ungefärlig punkt (en decimal, cirka 10 km) som träffar nära vinner på.
 */
/**
 * Län och ort för en position: för tips när man är strandad (länets trafikbolag och närtrafik,
 * taxi på orten). POST så att positionen inte hamnar i loggar; avrundad till cirka 1 km.
 */
async function handleArea(request, context) {
  if (request.method !== 'POST') return jsonResponse({ error: 'Använd POST med { lat, lon }.' }, 405, { Allow: 'POST' });
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const lat = Number(body && body.lat);
  const lon = Number(body && body.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 55 || lat > 69.2 || lon < 10.5 || lon > 24.3) {
    return jsonResponse({ error: 'Positionen ligger utanför Sverige.' }, 400);
  }
  const env = context && context.env;
  const rLat = lat.toFixed(2);
  const rLon = lon.toFixed(2);
  const cacheKey = new Request(`https://cache.alltiditid.se/area-v1/${rLat},${rLon}`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return jsonResponse(await cached.json(), 200, { 'Cache-Control': 'no-store' });
    } catch {
      // Hämta på nytt nedan
    }
  }
  if (!(await allowCall(env, 'places', PLACES_CALLS_PER_DAY))) return jsonResponse({ county: '', town: '', traffic: null }, 200);
  let county = '';
  let town = '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const geoKey = env && env.GEOAPIFY_KEY;
    if (geoKey) {
      const res = await upstreamFetch(
        `https://api.geoapify.com/v1/geocode/reverse?lat=${rLat}&lon=${rLon}&lang=sv&format=json&apiKey=${encodeURIComponent(geoKey)}`,
        { signal: controller.signal }
      );
      if (res.ok) {
        const p = ((await res.json()).results || [])[0] || {};
        county = p.state || p.county || '';
        town = p.city || p.town || p.village || p.suburb || '';
      }
    } else {
      const base = String((env && env.PHOTON_URL) || PHOTON_DEFAULT).replace(/\/$/, '');
      const res = await upstreamFetch(`${base}/reverse?lat=${rLat}&lon=${rLon}&lang=default`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'alltiditid.se (reseplanerare)' },
      });
      if (res.ok) {
        const p = (((await res.json()).features || [])[0] || {}).properties || {};
        county = p.state || p.county || '';
        town = p.city || p.town || p.village || p.locality || p.district || '';
      }
    }
  } catch {
    // Utan län blir tipsen allmänna
  } finally {
    clearTimeout(timer);
  }
  const traffic = trafficForCounty(county);
  const data = { county, town, traffic: traffic ? { name: traffic.name, url: traffic.url } : null };
  if (county) {
    await cachePut(cacheKey, jsonResponse(data, 200, { 'Cache-Control': 'max-age=2592000' }), context);
  }
  return jsonResponse(data, 200, { 'Cache-Control': 'no-store' });
}

/**
 * box: valfri ruta [västra, södra, östra, norra] som bara träffar inom den räknas, t.ex. kring en ort.
 */
async function lookupPlaces(q, env, context, bias, box = null) {
  const folded = foldPlace(q);
  if (folded.length < 3) return { places: [], source: '' };
  const geoKey = env && env.GEOAPIFY_KEY;
  const source = geoKey ? 'geoapify' : 'osm';
  const b = bias && Number.isFinite(bias.lat) && Number.isFinite(bias.lon) ? `${bias.lat.toFixed(1)},${bias.lon.toFixed(1)}` : 'se';
  const boxKey = box ? box.map((x) => x.toFixed(2)).join(',') : '';
  const cacheKey = new Request(`https://cache.alltiditid.se/places-v2/${source}/${b}${boxKey ? `/box${boxKey}` : ''}/${encodeURIComponent(folded)}`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Hämta på nytt nedan
    }
  }
  if (!(await allowCall(env, 'places', PLACES_CALLS_PER_DAY))) return { places: [], source };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  let places = [];
  try {
    if (geoKey) {
      const near = b === 'se' ? '' : `&bias=proximity:${b.split(',')[1]},${b.split(',')[0]}`;
      const res = await upstreamFetch(
        `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(q)}&filter=${box ? `rect:${boxKey}` : 'countrycode:se'}${near}&lang=sv&limit=8&format=json&apiKey=${encodeURIComponent(geoKey)}`,
        { signal: controller.signal }
      );
      if (!res.ok) throw new Error(String(res.status));
      places = geoapifyPlaces(await res.json());
    } else {
      const base = String((env && env.PHOTON_URL) || PHOTON_DEFAULT).replace(/\/$/, '');
      const near = b === 'se' ? '' : `&lat=${b.split(',')[0]}&lon=${b.split(',')[1]}`;
      const res = await upstreamFetch(`${base}/api/?q=${encodeURIComponent(q)}&limit=10&bbox=${box ? boxKey : SWEDEN_BBOX}${near}`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'alltiditid.se (reseplanerare)' },
      });
      if (!res.ok) throw new Error(String(res.status));
      places = photonPlaces(await res.json());
    }
  } catch {
    return { places: [], source };
  } finally {
    clearTimeout(timer);
  }
  const data = { places: places.slice(0, 8), source };
  await cachePut(cacheKey, jsonResponse(data, 200, { 'Cache-Control': 'public, max-age=604800' }), context);
  return data;
}

/**
 * Var en ort ligger ("älvsjö", "lund"), för "gata nr ort". Först OpenStreetMap (gratis),
 * sedan ResRobots hållplats med samma namn om rr finns. Sparas 30 dagar.
 * @returns {Promise<{ lat: number, lon: number } | null>}
 */
async function townPoint(town, env, context, rr) {
  const folded = foldPlace(town);
  if (folded.length < 2) return null;
  const cacheKey = new Request(`https://cache.alltiditid.se/town-v1/${encodeURIComponent(folded)}`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return (await cached.json()).point;
    } catch {
      // Leta på nytt nedan
    }
  }
  let point = null;
  const osm = rankPlaces(town, (await lookupPlaces(town, env, context, null).catch(() => ({ places: [] }))).places);
  if (osm[0] && osm[0].score >= SURE) point = { lat: osm[0].lat, lon: osm[0].lon };
  if (!point && rr) {
    try {
      const stops = rankPlaces(town, destinationCandidates(await rr(`location.name?input=${encodeURIComponent(town)}&maxNo=3`)).filter((c) => c.kind === 'stop'));
      if (stops[0] && stops[0].score >= SURE && Number.isFinite(stops[0].lat)) point = { lat: stops[0].lat, lon: stops[0].lon };
    } catch {
      point = null;
    }
  }
  if (point) await cachePut(cacheKey, jsonResponse({ point }, 200, { 'Cache-Control': 'public, max-age=2592000' }), context);
  return point;
}

/**
 * "Blåklintsvägen 4 älvsjö": sök gatan och numret nära orten, eftersom geokodarna inte
 * alltid förstår orten (stadsdelar som Älvsjö ligger i Stockholm). Bara när orten inte
 * redan gav en säker träff. Ger fler kandidater och ortens punkt att rangordna mot.
 */
async function addressInTown(addr, env, context, rr) {
  const town = await townPoint(addr.town, env, context, rr);
  if (!town) return { town: null, places: [] };
  const street = `${addr.street} ${addr.number}`;
  // Bara träffar kring orten (cirka 8 km åt varje håll), så att Skogås aldrig kommer med
  // när man skrev Älvsjö. Först huset, och bara om det saknas gatan (kartan har ofta inga
  // husnummer, t.ex. Blåklintsvägen i Herrängen). Ett anrop i taget, för att inte bli strypt.
  const box = [town.lon - 0.14, town.lat - 0.07, town.lon + 0.14, town.lat + 0.07];
  const fromRrP = rr ? rr(`location.name?input=${encodeURIComponent(street)}&maxNo=10&type=A`).then(destinationCandidates).catch(() => []) : Promise.resolve([]);
  const places = (await lookupPlaces(street, env, context, town, box).catch(() => ({ places: [] }))).places;
  if (!places.some((p) => kmBetween(p, town) <= 5 && placeScore(street, p.name, p.detail) >= SURE)) {
    places.push(...(await lookupPlaces(addr.street, env, context, town, box).catch(() => ({ places: [] }))).places);
  }
  return { town, places: [...(await fromRrP), ...places] };
}

// Sveriges gatunamn, orter och hållplatser (public/gatunamn/, byggda av scripts/build-streets.mjs
// från OpenStreetMap), för att rätta slarvig stavning innan geokodarna frågas: "Hjämlsjvgn" →
// Hjälmsjövägen. Läses via ASSETS som adressfilerna, så det kostar inga anrop.
const nameCache = new Map();

async function nameShardList(key, env) {
  let list = nameCache.get(key);
  if (list !== undefined) return list;
  list = [];
  try {
    const res = await env.ASSETS.fetch(new Request(`https://assets.local/gatunamn/${key}.json`));
    if (res.ok) list = prepareNames(await res.json());
  } catch {
    list = [];
  }
  if (nameCache.size > 120) nameCache.clear();
  nameCache.set(key, list);
  return list;
}

/**
 * Sökningen med rättad stavning och utskrivna förkortningar, eller null om inget ändras.
 * "hjämlsjvgn 4 älvsjö" → { text: "Hjälmsjövägen 4 älvsjö", cost }.
 */
/** restoreDiacritics mot namnlistan i public/gatunamn. Gratis: statiska filer, inga anrop utåt. */
async function withDiacritics(q, env) {
  if (/[åäöøæ]/i.test(q) || !/[ao]/i.test(q)) return q;
  if (!(env && env.ASSETS && typeof env.ASSETS.fetch === 'function')) return q;
  const words = (q.match(/\p{L}{4,}/gu) || []).filter((w) => /[ao]/i.test(w));
  if (!words.length) return q;
  const lists = new Map();
  await Promise.all(
    words.map(async (w) => {
      lists.set(w, (await Promise.all(shardsFor(w).map((k) => nameShardList(k, env)))).flat());
    })
  );
  return restoreDiacritics(q, (w) => (lists.get(w) || []).map((e) => e.name));
}

async function spellFix(q, env) {
  const target = correctionTarget(q);
  let prepared = [];
  const canRead = Boolean(env && env.ASSETS && typeof env.ASSETS.fetch === 'function');
  if (target && canRead) prepared = (await Promise.all(shardsFor(target.word).map((k) => nameShardList(k, env)))).flat();
  // Ingen träff och vokalen efter första bokstaven fattas ("hgrstnsvgn"): leta i filerna med en vokal där.
  if (target && canRead && correctName(target.word, prepared, 1).length === 0) {
    const more = vowelShardsFor(target.word);
    if (more.length) prepared = prepared.concat((await Promise.all(more.map((k) => nameShardList(k, env)))).flat());
  }
  return correctQuery(q, (w) => correctName(w, prepared));
}

/** Lika säker som rättningen: ett tydligt namn (få fel) får vara säkert, annars frågar appen. */
function trustFix(ranked, fix) {
  if (!fix || (fix.cost <= 1.5 && !fix.unclear)) return ranked;
  return ranked.map((p) => ({ ...p, score: Math.min(p.score, SURE - 0.05) }));
}

/** Platserna för en sökning: geokodaren, Lantmäteriets adresser och "gata nr ort" nära orten. */
async function placesFor(q, env, context, bias) {
  const [data, book] = await Promise.all([lookupPlaces(q, env, context, bias), addressBook(q, env).catch(() => [])]);
  let ranked = rankPlaces(q, [...book, ...data.places], { near: bias });
  const addr = splitAddress(q);
  if (addr && addr.town && !(ranked[0] && ranked[0].score >= SURE)) {
    const more = await addressInTown(addr, env, context, null);
    if (more.town) ranked = rankPlaces(q, [...book, ...data.places, ...more.places], { town: more.town });
  }
  return { ranked, source: data.source };
}

/** GET action=places&q=…[&lat=&lon=]: platser och adresser till förslagen under "Vart ska du?". */
async function handlePlaces(url, env, context) {
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  const bias = inSweden(lat, lon) ? { lat, lon } : null;
  let { ranked, source } = await placesFor(q, env, context, bias);
  let corrected = '';
  // Inget säkert: kanske slarvigt skrivet. Rätta stavningen och sök en gång till (cachas som vanligt).
  if (!(ranked[0] && ranked[0].score >= SURE)) {
    const fix = await spellFix(q, env);
    if (fix) {
      const again = await placesFor(fix.text, env, context, bias);
      if (again.ranked.length && (!ranked[0] || again.ranked[0].score > ranked[0].score)) {
        ranked = trustFix(again.ranked, fix);
        source = again.source || source;
        corrected = fix.text;
      }
    }
  }
  return jsonResponse({ places: ranked.slice(0, 5).map(({ source: _s, ...p }) => p), source, ...(corrected ? { corrected } : {}) }, 200, {
    'Cache-Control': 'public, max-age=3600',
  });
}

/**
 * POST action=plan med { to, fromId?, fromName?, lat?, lon? }.
 * Hela resan från där man står (eller från en hållplats) till vad som helst man skrev:
 * en hållplats, en adress eller en plats. Gång till första hållplatsen räknas in.
 * Positionen skickas i innehållet, inte i adressen, och sparas inte.
 */
/** Ett valt förslag från klienten: { kind: 'stop', id, name } eller { kind: 'poi'|'address'|'area', lat, lon, name }. */
function parseChosenPlace(p) {
  if (!p || typeof p !== 'object') return null;
  const name = String(p.name || '').trim().slice(0, 100);
  if (!name) return null;
  const detail = String(p.detail || '').trim().slice(0, 100);
  if (p.kind === 'stop' && /^\d{6,12}$/.test(String(p.id || '').split(',')[0])) {
    return { kind: 'stop', id: String(p.id).split(',')[0], name, detail };
  }
  const pLat = Number(p.lat);
  const pLon = Number(p.lon);
  if (!inSweden(pLat, pLon)) return null;
  const placeKind = ['poi', 'address', 'area'].includes(p.kind) ? p.kind : 'address';
  const type = /^[a-z_]{1,30}$/.test(String(p.type || '')) ? String(p.type) : '';
  return { kind: 'coord', lat: pLat, lon: pLon, name, detail, placeKind, type };
}

// Lantmäteriets adresser (public/adresser/, byggda av scripts/build-addresses.mjs): alla
// svenska husnummer, även de som kartan saknar (Blåklintsvägen 4A i Älvsjö). Filerna ligger
// bland sajtens egna filer och läses via ASSETS, så det kostar inga anrop. Finns de inte
// (före första bygget, eller i testerna) blir det inga träffar här.
const shardCache = new Map();

async function addressBook(text, env) {
  const addr = splitAddress(text);
  if (!addr || !env || !env.ASSETS || typeof env.ASSETS.fetch !== 'function') return [];
  const key = shardKey(addr.street);
  if (!key) return [];
  let shard = shardCache.get(key);
  if (shard === undefined) {
    shard = null;
    try {
      const res = await env.ASSETS.fetch(new Request(`https://assets.local/adresser/${key}.json`));
      if (res.ok) shard = await res.json();
    } catch {
      shard = null;
    }
    if (shardCache.size > 300) shardCache.clear();
    shardCache.set(key, shard);
  }
  const found = findInShard(shard, addr.street, addr.number);
  // Orten man skrev är oftast postorten (Älvsjö för 125 xx): de i den orten först.
  if (addr.town) {
    const inTown = found.filter((p) => placeScore(addr.town, p.detail) >= SURE);
    if (inTown.length) return inTown;
  }
  return found;
}

/**
 * Det man skrev ("Clarion sign", "Blåklintsvägen 4 älvsjö", "fruangen") till en plats:
 * hållplatser och adresser från ResRobot och namngivna platser (hotell, arenor) från
 * OpenStreetMap, jämförda med det man skrev. Den som passar bäst vinner, inte bara
 * ResRobots första träff. Används för både målet och en inskriven start.
 * near (där man står) används bara för att välja den närmaste av lika bra träffar
 * och skickas inte till platssökningen.
 */
async function findPlace(to, opts) {
  const found = await findPlaceAs(to, opts);
  if (found.sure) return found;
  // Inget säkert: kanske slarvigt skrivet ("Hjämlsjvgn"). Rätta stavningen och leta en gång till.
  const fix = await spellFix(to, opts.env);
  if (!fix) return found;
  const again = await findPlaceAs(fix.text, opts);
  if (!again.best || (found.best && found.ranked[0] && again.ranked[0] && again.ranked[0].score <= found.ranked[0].score)) return found;
  const ranked = trustFix(again.ranked, fix);
  return { ...again, ranked, best: again.best, sure: again.sure && Boolean(ranked[0] && ranked[0].score >= SURE), corrected: fix.text };
}

async function findPlaceAs(to, { rr, env, context, near = null }) {
  // Lantmäteriets adresser först: rätt hus i rätt ort är säkert, och då behövs inga fler anrop.
  const book = await addressBook(to, env);
  if (book.length) {
    const addr = splitAddress(to);
    const ranked = rankPlaces(to, book, { near });
    const towns = new Set(book.map((p) => p.detail));
    // Samma adress i flera orter och varken ort eller position: låt man välja.
    const clear = Boolean(addr && addr.town) || Boolean(near) || towns.size === 1;
    if (ranked[0] && ranked[0].score >= SURE && clear) return { best: ranked[0], sure: true, ranked, failed: false };
  }
  // Gatuadress (har en siffra): leta bland adresser först. type=A är HAFAS sätt att be om adresser.
  const lookups = /\d/.test(to) ? ['&type=A', ''] : ['', '&type=A'];
  const placesP = lookupPlaces(to, env, context, null).catch(() => ({ places: [] }));
  const fromRr = [];
  let failed = false;
  for (const type of lookups) {
    try {
      fromRr.push(...destinationCandidates(await rr(`location.name?input=${encodeURIComponent(to)}&maxNo=5${type}`)));
    } catch {
      failed = true;
    }
    if (rankPlaces(to, fromRr)[0]?.score >= SURE) break;
  }
  const all = [...book, ...fromRr, ...(await placesP).places];
  let ranked = rankPlaces(to, all, { near });
  // "Blåklintsvägen 4 älvsjö": om orten inte gav en säker träff, sök gatan nära orten.
  const addr = splitAddress(to);
  if (addr && addr.town && !(ranked[0] && ranked[0].score >= SURE)) {
    const more = await addressInTown(addr, env, context, rr);
    if (more.town) {
      ranked = rankPlaces(to, [...all, ...more.places], { town: more.town });
      // Man skrev en ort: välj aldrig en adress i en annan ort utan att fråga.
      const inTown = ranked.filter((p) => kmBetween(p, more.town) <= 5);
      if (inTown.length === 0) {
        return { best: null, sure: false, ranked, failed, townMiss: { street: `${addr.street} ${addr.number}`, town: addr.town } };
      }
      ranked = [...inTown, ...ranked.filter((p) => !inTown.includes(p))];
    }
  }
  // Inget passar orden: ta ResRobots egen gissning, men säg det.
  const best = ranked[0] || fromRr[0] || null;
  return { best, sure: Boolean(ranked[0] && ranked[0].score >= SURE), ranked, failed };
}

/**
 * Bytestid som trafikbolaget (Nils 11 dec 2026): ResRobot kräver ibland längre byte än 9 min
 * och ger då ett tidigare tåg och lång väntan (Lund C 08:11, 39 min i Hässleholm, i stället för
 * 08:41 och 9 min). För högst två resor med lång väntan: ett anrop "framme vid bytet senast
 * avgång minus 9 min" från samma start, och den senaste som går ersätter början av resan.
 */
/**
 * Närmare än så är hållplatsen där man står (Hässleholm C, 0 m): ingen rad alls.
 * Gränsen för "härifrån går inget" (1 000 m, Nils 11 dec 2026) ligger i JourneyPlan.tsx.
 */
const FAR_START_MIN_METERS = 150;

async function tightenChanges(trips, origin, rr, clean) {
  if (!origin || !Array.isArray(trips) || trips.length === 0) return trips;
  const jobs = [];
  for (let i = 0; i < trips.length && jobs.length < 2; i++) {
    const info = longWait(trips[i]);
    if (info && /^\d{6,12}$/.test(info.stop.id)) jobs.push({ i, info });
  }
  if (jobs.length === 0) return trips;
  const out = [...trips];
  await Promise.all(
    jobs.map(async ({ i, info }) => {
      try {
        const raw = await rr(`trip?${origin}&destId=${info.stop.id}&date=${info.latest.date}&time=${info.latest.time}&searchForArrival=1&passlist=0`);
        let best = null;
        for (const prefix of mapTrips(raw, { max: 6, clean })) {
          const t = withLaterStart(trips[i], info, prefix);
          if (t && !t.unreachable && (!best || `${t.depDate} ${t.dep}` > `${best.depDate} ${best.dep}`)) best = t;
        }
        if (best) out[i] = best;
      } catch {
        // Då står ResRobots resa kvar.
      }
    })
  );
  return latestOfSameRide(out).sort((a, b) => `${a.depDate} ${a.dep}`.localeCompare(`${b.depDate} ${b.dep}`));
}

/** Bussen från närmaste hållplats: vald tid plus promenaden, med rätt dygn över midnatt. */
function busWhenAt(date, time, minutes) {
  const ms = date ? parseStockholm(`${date}T${time}`) : NaN;
  if (Number.isFinite(ms)) {
    const later = ms + minutes * 60_000;
    return `&date=${stockholmDay(later)}&time=${stockholmClock(later)}`;
  }
  return `${date ? `&date=${date}` : ''}&time=${minusMinutes(time, -minutes)}`;
}

async function handlePlan(request, keys, context) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Använd POST.' }, 405, { Allow: 'POST' });
  }
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const to = String((body && body.to) || '').trim().slice(0, 100);
  let lat = Number(body && body.lat);
  let lon = Number(body && body.lon);
  let fromId = String((body && body.fromId) || '').split(',')[0].trim();
  let fromName = String((body && body.fromName) || '').trim().slice(0, 80);
  let fromCoord = inSweden(lat, lon);
  // Utan position: var man startar, som text ("Blåklintsvägen 4 älvsjö", "fruängen").
  // Söks upp på samma sätt som målet. Ett valt förslag kommer i stället som fromId eller lat/lon.
  const typedFrom = !fromCoord && !/^\d{6,12}$/.test(fromId) ? String((body && body.from) || '').trim().slice(0, 100) : '';
  // Valfri tid: ett datum och en tid, och om tiden gäller avgång eller senaste ankomst.
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body && body.date)) ? String(body.date) : '';
  const time = /^\d{2}:\d{2}$/.test(String(body && body.time)) ? String(body.time) : '';
  const arrive = Boolean(body && body.arrive) && Boolean(time);
  // En bokad biljett: flera resor som kommer fram före tiden, så att appen kan välja en med
  // marginal och visa en reserv.
  const ticket = arrive && Boolean(body && body.ticket);
  const when = `${date ? `&date=${date}` : ''}${time ? `&time=${time}` : ''}${arrive ? '&searchForArrival=1' : ''}`;
  if (!keys.resrobot) return jsonResponse({ error: 'Reseplaneraren är inte konfigurerad.' }, 501);

  const env = context && context.env;
  // Ett valt förslag: hållplatsens id eller platsens koordinater. Då behövs ingen sökning.
  const chosen = parseChosenPlace(body && body.place);
  const origin = typedFrom ? `t${encodeURIComponent(foldPlace(typedFrom))}` : fromCoord ? `c${lat.toFixed(3)},${lon.toFixed(3)}` : `s${fromId}`;
  const target = chosen ? (chosen.kind === 'stop' ? `id${chosen.id}` : `c${chosen.lat.toFixed(4)},${chosen.lon.toFixed(4)}`) : to.toLowerCase();
  const rr = (path) =>
    upstreamFetch(`${RESROBOT_BASE}/${path}&format=json&lang=sv&accessId=${encodeURIComponent(keys.resrobot)}`).then((res) => {
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    });

  // "Fler resor" (Nils 11 dec 2026): sex resor till, från samma start och mål, efter den sista
  // som syns. Inga nya sökningar på platserna: servern skickade start och mål med förra svaret.
  const moreReq = body && body.more && typeof body.more === 'object' ? body.more : null;
  if (moreReq) {
    const o = safeEnd(moreReq.origin, 'origin');
    const d = safeEnd(moreReq.dest, 'dest');
    const mDate = /^\d{4}-\d{2}-\d{2}$/.test(String(moreReq.date)) ? String(moreReq.date) : '';
    const mTime = /^\d{2}:\d{2}$/.test(String(moreReq.time)) ? String(moreReq.time) : '';
    if (!o || !d || !mDate || !mTime) return jsonResponse({ error: 'Kunde inte hämta fler resor.' }, 400);
    const moreKey = new Request(`https://cache.alltiditid.se/plan-fler-v2/${encodeURIComponent(o)}/${encodeURIComponent(d)}/${mDate}/${mTime}`);
    const hit = await cacheGet(moreKey);
    if (hit) {
      try {
        return jsonResponse(await hit.json(), 200, { 'Cache-Control': 'no-store' });
      } catch {
        // Hämta på nytt nedan
      }
    }
    if (!(await allowCall(context && context.env, 'resrobot-plan', PLAN_CALLS_PER_DAY))) {
      return jsonResponse({ error: 'Reseplaneraren har nått dagens gräns. Försök igen i morgon.' }, 429);
    }
    let more = [];
    try {
      more = latestOfSameRide(mapTrips(await rr(`trip?${o}&${d}&date=${mDate}&time=${mTime}&numF=6&passlist=0`), { max: 6, clean: (n) => cleanPlaceName(n) || n }));
    } catch {
      return jsonResponse({ error: 'Kunde inte hämta fler resor just nu.' }, 502);
    }
    more = await tightenChanges(more, o, rr, (n) => cleanPlaceName(n) || n);
    more = nameEnds(more, { from: String(moreReq.from || '').slice(0, 100), to: String(moreReq.to || '').slice(0, 100) });
    try {
      const ops = Array.from(new Set(more.flatMap((tr) => tr.legs.filter((l) => l.kind === 'ride').map((l) => gtfsOperator({ name: l.operator || l.agency || '' })))));
      const all = await Promise.race([
        gatherDisruptions(context && context.env, context, { regional: ops.slice(0, 3) }),
        new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
      ]);
      if (all) more = more.map((tr) => legNotes(tr, all.items, { now: all.now }));
    } catch {
      // Utan störningstexter.
    }
    const after = laterFrom(more);
    const out = { trips: more, ...(after && more.length ? { next: { ...moreReq, origin: o, dest: d, ...after } } : {}) };
    await cachePut(moreKey, jsonResponse(out, 200, { 'Cache-Control': 'public, max-age=60' }), context);
    return jsonResponse(out, 200, { 'Cache-Control': 'no-store' });
  }

  if (to.length < 2) return jsonResponse({ error: 'Skriv vart du ska.' }, 400);
  if (!fromCoord && !/^\d{6,12}$/.test(fromId) && typedFrom.length < 2) return jsonResponse({ error: 'Skriv var du startar.' }, 400);
  const cacheKey = new Request(
    `https://cache.alltiditid.se/plan-v9/${origin}/${encodeURIComponent(target)}/${date || 'idag'}/${time || 'nu'}/${ticket ? 'biljett' : arrive ? 'framme' : 'avgang'}`
  );
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return jsonResponse(await cached.json(), 200, { 'Cache-Control': 'no-store' });
    } catch {
      // Hämta på nytt nedan
    }
  }
  if (!(await allowCall(env, 'resrobot-plan', PLAN_CALLS_PER_DAY))) {
    return jsonResponse({ error: 'Reseplaneraren har nått dagens gräns. Försök igen i morgon.' }, 429);
  }

  // Inskriven start: en hållplats blir fromId, en adress eller plats blir koordinater.
  let fromLabel = '';
  // Där resan börjar, för att välja det närmaste av lika bra mål.
  let startPoint = fromCoord ? { lat, lon } : null;
  if (typedFrom) {
    const start = await findPlace(typedFrom, { rr, env, context });
    if (!start.best && start.failed) return jsonResponse({ error: 'Kunde inte söka just nu.' }, 502);
    if (!start.best) return jsonResponse({ error: `Hittade ingen plats som heter ${typedFrom}.`, fromNotFound: true }, 404);
    fromLabel = cleanPlaceName(start.best.name) || start.best.name;
    if (Number.isFinite(start.best.lat) && Number.isFinite(start.best.lon)) startPoint = { lat: start.best.lat, lon: start.best.lon };
    if (start.best.kind === 'stop') {
      fromId = start.best.id;
      fromName = start.best.name;
    } else {
      lat = start.best.lat;
      lon = start.best.lon;
      fromCoord = true;
    }
  }

  let dest = chosen;
  let sure = Boolean(chosen);
  let alternatives = [];
  if (!dest) {
    const found = await findPlace(to, { rr, env, context, near: startPoint });
    const { ranked, failed } = found;
    dest = found.best;
    sure = found.sure;
    if (found.townMiss) {
      const town = found.townMiss.town.charAt(0).toUpperCase() + found.townMiss.town.slice(1);
      return jsonResponse({ error: `Hittade inte ${found.townMiss.street} i ${town}. Prova bara gatan, eller välj ett förslag under fältet.`, townMiss: true }, 404);
    }
    if (!dest && failed) return jsonResponse({ error: 'Kunde inte söka just nu.' }, 502);
    if (!dest) return jsonResponse({ error: `Hittade ingen plats som heter ${to}.` }, 404);
    alternatives = ranked
      .filter((p) => p !== dest)
      .slice(0, 3)
      .map(({ kind, id, name, detail, type, lat: pLat, lon: pLon }) => ({ kind, id, name, detail, type, lat: pLat, lon: pLon }));
    if (dest.kind !== 'stop') dest = { ...dest, kind: 'coord', placeKind: dest.kind };
  }

  // Start och mål är samma plats (man sitter hemma och skriver sin egen adress): säg det,
  // i stället för en resa fram och tillbaka.
  const destName = cleanPlaceName(dest.name) || dest.name;
  const sameStop = !fromCoord && dest.kind === 'stop' && dest.id === fromId;
  const sameSpot =
    fromCoord && Number.isFinite(Number(dest.lat)) && Number.isFinite(Number(dest.lon)) && distanceMeters(lat, lon, Number(dest.lat), Number(dest.lon)) < 200;
  if (sameStop || sameSpot) {
    return jsonResponse({ error: sameStop || sure ? `Du är redan vid ${destName}. Start och mål är samma plats.` : `Du är redan framme: ${destName} ligger mindre än 200 m bort.`, to: destName, samePlace: true }, 409);
  }

  const destPart = dest.kind === 'stop' ? `destId=${dest.id}` : `destCoordLat=${dest.lat}&destCoordLong=${dest.lon}`;
  const originPart = (id) =>
    fromCoord ? `originCoordLat=${lat.toFixed(5)}&originCoordLong=${lon.toFixed(5)}` : `originId=${id}`;
  const clean = (n) => cleanPlaceName(n) || n;
  // Sex resor från ResRobot, sedan bort med de som bara väntar in samma sista buss eller tåg
  // (latestOfSameRide). Blir det färre än fyra kvar: en sida till med senare resor (scrF).
  // Sex syns från början, och "Fler resor" hämtar sex till (Nils 11 dec 2026).
  const SHOW = 6;
  // Starten som gav resorna, till "Fler resor".
  let usedOrigin = '';
  const tripsFor = async (origin) => {
    usedOrigin = origin;
    const raw = await rr(`trip?${origin}&${destPart}${when}&${ticket ? 'numB=4&numF=1' : 'numF=6'}&passlist=0`);
    if (ticket) return mapTrips(raw, { clean });
    let list = latestOfSameRide(mapTrips(raw, { max: 6, clean }));
    if (list.length < 4 && !arrive && raw && raw.scrF) {
      try {
        const more = await rr(`trip?${origin}&${destPart}&context=${encodeURIComponent(raw.scrF)}&numF=6&passlist=0`);
        list = latestOfSameRide([...list, ...mapTrips(more, { max: 6, clean })]);
      } catch {
        // Då räcker de vi har.
      }
    }
    return list.slice(0, SHOW);
  };
  const tripFrom = (id) => tripsFor(originPart(id));

  let trips = [];
  try {
    trips = await tripFrom(fromId);
  } catch {
    trips = [];
  }
  // Samlade stationer (740098…) känner ResRobot inte alltid till: leta upp hållplatsen på namnet.
  if (trips.length === 0 && !fromCoord && fromName) {
    try {
      const alt = pickDestination(await rr(`location.name?input=${encodeURIComponent(fromName)}&maxNo=3`));
      if (alt && alt.kind === 'stop' && alt.id !== fromId) trips = await tripFrom(alt.id);
    } catch {
      trips = [];
    }
  }
  // På landet: ingen hållplats inom gångavstånd från positionen. Planera från närmaste hållplats
  // inom 20 km (fem försök) och säg hur långt bort den ligger, i stället för "ingen resa".
  let farStart = null;
  if (trips.length === 0 && fromCoord) {
    try {
      const near = await rr(`location.nearbystops?originCoordLat=${lat.toFixed(4)}&originCoordLong=${lon.toFixed(4)}&r=20000&maxNo=5`);
      const list = Array.isArray(near.stopLocationOrCoordLocation)
        ? near.stopLocationOrCoordLocation.map((i) => i && i.StopLocation).filter((x) => x && x.extId)
        : [];
      for (const st of list) {
        const t = await tripsFor(`originId=${st.extId}`);
        if (t.length) {
          trips = t;
          const meters = Number.isFinite(Number(st.dist)) ? Math.round(Number(st.dist)) : Math.round(distanceMeters(lat, lon, Number(st.lat), Number(st.lon)));
          // Hållplatsen man står vid (Hässleholm C, 0 m) är ingen "härifrån går inget" (Nils 11 dec 2026).
          if (meters >= FAR_START_MIN_METERS) farStart = { name: tidyStopName(st.name), meters };
          break;
        }
      }
    } catch {
      // Då blir det "ingen resa" nedan
    }
  }
  if (trips.length === 0) return jsonResponse({ error: `Hittade ingen resa till ${dest.name}.`, to: dest.name }, 404);

  // Lång promenad till första hållplatsen (Fruängen i stället för bussen från Herrängens gård):
  // sök också från närmaste hållplats, med promenaden dit först. Vilken som står först beror på
  // när bussen går: samma tåg och senare hemifrån, eller kortare promenad, vinner.
  const longWalk = fromCoord && !farStart && !ticket ? trips.map((tr) => longFirstWalk(tr)).find(Boolean) : null;
  if (longWalk) {
    try {
      const near = await rr(`location.nearbystops?originCoordLat=${lat.toFixed(5)}&originCoordLong=${lon.toFixed(5)}&r=800&maxNo=3`);
      const list = Array.isArray(near.stopLocationOrCoordLocation)
        ? near.stopLocationOrCoordLocation.map((i) => i && i.StopLocation).filter((x) => x && x.extId)
        : [];
      const farName = foldPlace(longWalk.to.name);
      const stop = list.find((st) => foldPlace(cleanPlaceName(st.name) || st.name) !== farName);
      if (stop) {
        const meters = Number.isFinite(Number(stop.dist)) ? Math.round(Number(stop.dist)) : Math.round(distanceMeters(lat, lon, Number(stop.lat), Number(stop.lon)));
        // Samma räkning som mapTrips: omväg på gatan och ungefär 80 m i minuten.
        const minutes = Math.max(1, Math.ceil((meters * 1.25) / 80));
        if (minutes < longWalk.minutes) {
          const nowMs = Date.now();
          const busWhen = arrive
            ? when
            : time
              ? busWhenAt(date, time, minutes)
              : `&date=${stockholmDay(nowMs + minutes * 60_000)}&time=${stockholmClock(nowMs + minutes * 60_000)}`;
          const bus = mapTrips(await rr(`trip?originId=${stop.extId}&${destPart}${busWhen}&numF=3&passlist=0`), { clean: (n) => cleanPlaceName(n) || n });
          const stopName = cleanPlaceName(stop.name) || stop.name;
          trips = mergeStarts(trips, withStartWalk(bus, { from: longWalk.from, stopName, meters, minutes }));
        }
      }
    } catch {
      // Då blir det resorna där man går hela vägen.
    }
  }

  if (!ticket) trips = await tightenChanges(trips, usedOrigin, rr, clean);
  // Sista promenaden till ett område eller en adress: målets namn, aldrig koordinater.
  trips = nameEnds(trips, { from: fromLabel, to: destName });
  // Störningar på resans delar (Nils 9 dec 2026): samma listor som sidan Störningar. Regionala
  // bolag hämtas bara för de bolag som finns i resorna; övriga läses ur cachen. Får aldrig stoppa sökningen.
  try {
    const ops = Array.from(new Set(trips.flatMap((tr) => tr.legs.filter((l) => l.kind === 'ride').map((l) => gtfsOperator({ name: l.operator || l.agency || '' })))));
    const all = await Promise.race([
      gatherDisruptions(env, context, { regional: ops.slice(0, 3) }),
      new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (all) trips = trips.map((tr) => legNotes(tr, all.items, { now: all.now }));
  } catch {
    // Resorna utan störningstexter.
  }

  const data = {
    ...(farStart ? { farStart } : {}),
    to: cleanPlaceName(dest.name) || dest.name,
    // Vad texten tolkades som, så att man ser det innan man åker: hållplats, plats eller adress.
    toKind: dest.kind === 'stop' ? 'stop' : dest.placeKind || 'address',
    toDetail: dest.detail || '',
    toType: dest.type || '',
    sure,
    ...(alternatives.length ? { alternatives } : {}),
    fromHere: fromCoord && !typedFrom,
    ...(fromLabel ? { from: fromLabel } : {}),
    date,
    time,
    arrive,
    trips,
  };
  // "Fler resor": bara när man åker efter en tid, inte med biljett eller "framme senast".
  const after = !ticket && !arrive ? laterFrom(trips) : null;
  if (after && safeEnd(usedOrigin, 'origin') && safeEnd(destPart, 'dest')) {
    data.next = { origin: usedOrigin, dest: destPart, from: fromLabel, to: destName, ...after };
  }
  await cachePut(cacheKey, jsonResponse(data, 200, { 'Cache-Control': 'public, max-age=60' }), context);
  return jsonResponse(data, 200, { 'Cache-Control': 'no-store' });
}

async function handleNearby(request, keys, context) {
  // Positionen skickas i anropets innehåll (POST), inte i adressen, så att den
  // inte hamnar i loggar, webbläsarhistorik eller mellanlagringar som sparar adresser.
  if (request.method !== 'POST') {
    return jsonResponse({ stops: [], error: 'Använd POST med { lat, lon }.' }, 405, { Allow: 'POST' });
  }
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  let lat = Number(body && body.lat);
  let lon = Number(body && body.lon);
  // Utan position: man skriver var man är (hållplats eller adress), och den platsen används i stället.
  let place = null;
  const q = typeof body?.q === 'string' ? body.q.trim().slice(0, 80) : '';
  if (q.length >= 2) {
    if (!keys.resrobot) return jsonResponse({ stops: [], error: 'Sök nära mig är inte konfigurerat.' }, 501);
    const found = [];
    for (const type of /\d/.test(q) ? ['&type=A', ''] : ['', '&type=A']) {
      try {
        const r = await upstreamFetch(
          `${RESROBOT_BASE}/location.name?input=${encodeURIComponent(q)}&maxNo=5${type}&format=json&accessId=${encodeURIComponent(keys.resrobot)}`
        );
        if (r.ok) found.push(...destinationCandidates(await r.json()).filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon)));
      } catch {
        // Prova nästa sorts träff
      }
      if (rankPlaces(q, found)[0]?.score >= SURE) break;
    }
    const best = rankPlaces(q, found)[0] || found[0];
    if (!best) return jsonResponse({ stops: [], error: `Hittade ingen plats som heter ”${q}”.` }, 404);
    lat = best.lat;
    lon = best.lon;
    place = { name: best.name, lat: Number(lat.toFixed(4)), lon: Number(lon.toFixed(4)) };
  }
  // Ungefär Sveriges utbredning; allt annat är fel eller utanför trafikdatan.
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 55 || lat > 69.2 || lon < 10.5 || lon > 24.3) {
    return jsonResponse({ stops: [], error: 'Positionen ligger utanför Sverige.' }, 400);
  }
  if (!keys.resrobot) {
    return jsonResponse({ stops: [], error: 'Sök nära mig är inte konfigurerat.' }, 501);
  }

  // wide: Hem vill se vilka linjer som finns runt en, inte bara de närmaste busshållplatserna.
  // Då hämtas fler hållplatser inom 2 km, och den närmaste per trafikslag väljs ut.
  const wide = Boolean(body && body.wide);
  const rLat = lat.toFixed(3);
  const rLon = lon.toFixed(3);
  const cacheKey = new Request(`https://cache.alltiditid.se/nearby-v1${wide ? '-wide' : ''}/${rLat},${rLon}`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      const data = await cached.json();
      return jsonResponse(place ? { ...data, place } : data, 200, { 'Cache-Control': 'no-store' });
    } catch {
      // Hämta på nytt nedan
    }
  }

  const fetchStops = async (r, maxNo) => {
    const res = await upstreamFetch(
      `${RESROBOT_BASE}/location.nearbystops?originCoordLat=${rLat}&originCoordLong=${rLon}` +
        `&r=${r}&maxNo=${maxNo}&format=json&accessId=${encodeURIComponent(keys.resrobot)}`
    );
    if (!res.ok) throw new Error(`Trafiklab svarade med status ${res.status}`);
    const data = await res.json();
    return Array.isArray(data.stopLocationOrCoordLocation)
      ? data.stopLocationOrCoordLocation.map((item) => item && item.StopLocation).filter(Boolean)
      : Array.isArray(data.StopLocation)
      ? data.StopLocation
      : [];
  };
  let raw;
  try {
    raw = await fetchStops(wide ? 2000 : 1500, wide ? 80 : 10);
    // På landet: ingen hållplats inom 2 km betyder inte att det saknas en väg. Leta upp till 10 km
    // (ResRobots max), så att man alltid får den närmaste hållplatsen att gå eller åka till.
    if (wide && raw.length === 0) raw = await fetchStops(10000, 12);
  } catch (err) {
    return jsonResponse({ stops: [], error: 'Kunde inte hitta hållplatser nära dig just nu.' }, 502);
  }

  const seen = new Set();
  const all = raw
    .filter((st) => st && st.extId)
    .map((st) => ({
      id: String(st.extId),
      name: tidyStopName(st.name),
      distance: Number.isFinite(Number(st.dist))
        ? Math.round(Number(st.dist))
        : Math.round(distanceMeters(lat, lon, Number(st.lat), Number(st.lon))),
      modes: stopModes(st),
    }))
    .filter((st) => st.name && !seen.has(st.id) && seen.add(st.id))
    .sort((a, b) => a.distance - b.distance);
  const stops = wide ? pickByMode(all) : all.slice(0, 6).map(({ modes, ...rest }) => rest);

  // Cloudflare-cachen (nyckel = avrundad position) får spara svaret i 5 min, men
  // webbläsare och mellanled ska inte göra det.
  await cachePut(
    cacheKey,
    jsonResponse({ stops }, 200, { 'Cache-Control': 'max-age=300' }),
    context
  );
  return jsonResponse(place ? { stops, place } : { stops }, 200, { 'Cache-Control': 'no-store' });
}

/** ResRobots produktmask (products, eller cls i productAtStop) → trafikslag vid hållplatsen. */
function stopModes(st) {
  let mask = Number(st && st.products) || 0;
  for (const p of Array.isArray(st && st.productAtStop) ? st.productAtStop : []) mask |= Number(p && p.cls) || 0;
  const out = [];
  if (mask & (2 | 4)) out.push('train');
  if (mask & 16) out.push('commuter');
  if (mask & 32) out.push('subway');
  if (mask & 64) out.push('tram');
  if (mask & (8 | 128)) out.push('bus');
  if (mask & 256) out.push('ferry');
  // Ingen produktmask i svaret: gissa på namnet ("Fruängen T-bana", "Älvsjö station").
  if (out.length === 0) {
    const n = String((st && st.name) || '').toLowerCase();
    if (/t-bana|tunnelbana/.test(n)) out.push('subway');
    else if (/station|centralstation|\bc\b/.test(n)) out.push('train');
    else if (/brygga|färjeläge|kaj/.test(n)) out.push('ferry');
    else out.push('bus');
  }
  return out;
}

/**
 * Hem: de tre närmaste hållplatserna, plus den närmaste för varje annat trafikslag
 * (T-bana, pendeltåg, tåg, spårvagn, båt) inom 2 km. Högst sex, närmast först.
 */
export function pickByMode(all) {
  const picked = all.slice(0, 3);
  for (const mode of ['subway', 'commuter', 'train', 'tram', 'ferry']) {
    if (picked.some((p) => (p.modes || []).includes(mode))) continue;
    const hit = all.find((st) => (st.modes || []).includes(mode));
    if (hit && !picked.includes(hit)) picked.push(hit);
  }
  return picked.slice(0, 6).sort((a, b) => a.distance - b.distance);
}

/** Max antal hållplatser som kan slås ihop till en tavla (t.ex. Göteborg C). */
const MAX_COMBINED_STOPS = 4;

/** Kort hållplatsnamn utan ortsprefix, för att visa vilken del av en sammanslagen tavla. */
function shortStopLabel(name) {
  return String(name || '')
    .split('/')[0]
    .replace(/^(göteborg|stockholm|malmö)\s+/i, '')
    .trim();
}

/**
 * Tidtabell när realtiden är tom: Trafiklab Realtime visar bara en kort stund framåt, så
 * på landsbygden (Vilhelmina, Arjeplog) blev tavlan tom fast bussen går om två timmar.
 * Då frågas ResRobot med ett längre fönster. Högst så här många gånger per dygn, eftersom
 * ResRobot-nyckeln har en mindre kvot.
 */
const TIMETABLE_FALLBACK_MINUTES = 360;
const TIMETABLE_FALLBACK_PER_DAY = 1500;
/** En tom eller tidtabellsbaserad tavla ändras sällan: cacha den längre (sekunder). */
const TIMETABLE_CACHE_SECONDS = 120;

/** Hämtar en hållplats tavla: Trafiklab Realtime först, ResRobot som reserv. */
/**
 * En hållplats rådata från Trafiklab sparas 30 s, delat mellan alla varianter av tavlan
 * (trafikslag, stationsnamn, kombinerade id:n, Byten), så att samma hållplats inte hämtas
 * en gång per variant (backendpanelen B7). Trafiklab cachar själva listan i 60 s.
 */
const ONE_BOARD_CACHE_SECONDS = 30;
async function fetchOneBoard(keys, stopId, direction, at, context) {
  const key = new Request(`https://cache.alltiditid.se/hallplats-v1/${encodeURIComponent(stopId)}/${direction}/${encodeURIComponent(at || 'nu')}`);
  const hit = await cacheGet(key);
  if (hit) {
    try {
      return await hit.json();
    } catch {
      // Hämta på nytt nedan.
    }
  }
  const board = await fetchOneBoardUncached(keys, stopId, direction, at, context);
  // En sparad kopia i 20 min: svarar ingen källa (t.ex. 429 från Trafiklab) visas den,
  // märkt som sparad, i stället för ett fel.
  const savedKey = new Request(`https://cache.alltiditid.se/hallplats-sparad-v1/${encodeURIComponent(stopId)}/${direction}/${encodeURIComponent(at || 'nu')}`);
  if (!board.error) {
    await cachePut(key, new Response(JSON.stringify(board), { headers: { 'Cache-Control': `max-age=${ONE_BOARD_CACHE_SECONDS}` } }), context);
    if (!board.timetable) await cachePut(savedKey, new Response(JSON.stringify({ ...board, savedAtMs: Date.now() }), { headers: { 'Cache-Control': 'max-age=1200' } }), context);
    return board;
  }
  const saved = await cacheGet(savedKey);
  if (saved) {
    try {
      const old = await saved.json();
      // Det som redan gått tas bort ur den sparade tavlan.
      const nowLocal = swedishDateTime(new Date(Date.now() - 2 * 60000).toISOString());
      const left = (old.departures || []).filter((d) => {
        const t = Date.parse(`${d._scheduledLocal}:00Z`) + Math.max(0, Number(d._offsetMin) || 0) * 60000;
        return Number.isNaN(t) || t >= Date.parse(`${nowLocal}:00Z`);
      });
      return { ...old, departures: left, saved: true };
    } catch {
      // Inget sparat att visa.
    }
  }
  return board;
}

async function fetchOneBoardUncached(keys, stopId, direction, at, context) {
  let lastError = null;
  // Har Trafiklab nyss svarat 429 hoppar vi över dem tills Retry-After gått ut.
  const throttled = keys.realtime ? await failedRecently('trafiklab-realtime-429') : false;
  if (throttled) lastError = new Error('Trafiklab Realtime: 429, väntar');
  if (keys.realtime && !throttled) {
    try {
      const board = await realtimeBoard(keys.realtime, stopId, direction, at);
      if (board.departures.length === 0 && keys.resrobot && !at) {
        const env = context && context.env;
        if (await allowCall(env, 'resrobot-tidtabell', TIMETABLE_FALLBACK_PER_DAY)) {
          try {
            const timetable = await resrobotBoard(keys.resrobot, stopId, direction, TIMETABLE_FALLBACK_MINUTES);
            if (timetable.departures.length > 0) {
              return {
                ...timetable,
                stopName: board.stopName,
                coords: board.coords,
                stopId,
                source: 'resrobot',
                timetable: true,
              };
            }
            // Tidtabellen svarade och är också tom: inget går de närmaste sex timmarna.
            return { ...board, stopId, source: 'trafiklab-realtime', timetable: true, timetableEmpty: true };
          } catch {
            // Tidtabellen gick inte att hämta: visa den tomma realtidstavlan.
          }
        }
        return { ...board, stopId, source: 'trafiklab-realtime', timetable: true };
      }
      return { ...board, stopId, source: 'trafiklab-realtime' };
    } catch (err) {
      lastError = err;
    }
  }
  if (keys.resrobot) {
    try {
      const board = await resrobotBoard(keys.resrobot, stopId, direction, 120, at);
      return { ...board, stopId, source: 'resrobot' };
    } catch (err) {
      lastError = err;
    }
  }
  return { stopId, error: lastError || new Error('Kunde inte hämta trafikinformation just nu.') };
}

/** Lägger Västtrafiks realtid på en hållplats avgångar (om det behövs). */
// ---------------------------------------------------------------------------
// SL Transport API (realtid för SL, ingen nyckel)
// ---------------------------------------------------------------------------
//
// Trafiklab saknar ofta realtid för SL:s bussar och tunnelbana. SL:s eget API har
// prognoser för nästan alla avgångar men egna "site"-id:n, så Trafiklab-hållplatsen
// översätts till närmaste SL-site (via koordinater och namn) och cachas en vecka.

const SL_BASE = 'https://transport.integration.sl.se/v1';
const SL_SITE_MAX_METERS = 400;
const SL_FORECAST_MIN = 60;

/** Trafikbolagets namn som avsändare av en text: "Storstockholms Lokaltrafik" → "SL". */
function senderLabel(agency) {
  const name = String(agency || '').trim();
  if (/^sl$|storstockholms lokaltrafik/i.test(name)) return 'SL';
  return name;
}

function isSlDeparture(d) {
  if (/^sl$|storstockholms lokaltrafik/i.test(String(d._agency || '').trim())) return true;
  // Okänd operatör men inom Stockholms län: prova också. Matchningen kräver ändå samma
  // linje och samma ordinarie minut hos SL, så andra bolags turer påverkas inte.
  const c = d._coords;
  return Boolean(
    c && !isVasttrafikDeparture(d) && c.lat > 58.7 && c.lat < 60.3 && c.lon > 17.2 && c.lon < 19.4
  );
}

function slNameKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\b(t-bana|tunnelbana|station|stockholm)\b/g, '')
    .replace(/[^a-zåäö0-9]/g, '');
}

/** Alla SL-sites som [id, namn, lat, lon], cachat ett dygn (originalet är 1,3 MB). */
async function fetchSlSites(context) {
  const cacheKey = new Request('https://cache.alltiditid.se/sl/sites-v1');
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Hämta om nedan
    }
  }
  if (await failedRecently('sl-sites')) throw new Error('SL sites felade nyss');
  const res = await upstreamFetch(`${SL_BASE}/sites`);
  if (!res.ok) {
    await markFailed('sl-sites', context, 300);
    throw new Error(`SL sites ${res.status}`);
  }
  const data = await res.json();
  const compact = (Array.isArray(data) ? data : [])
    .filter((x) => x && x.id && typeof x.lat === 'number' && typeof x.lon === 'number')
    .map((x) => [x.id, String(x.name || ''), x.lat, x.lon]);
  // SL har tusentals hållplatser: en tom lista är ett ändrat format, inte sanningen. Den sparas
  // inte, annars stängs SL:s realtid av ett helt dygn (backendpanelen runda 2).
  if (compact.length === 0) {
    await markFailed('sl-sites', context, 300);
    throw new Error('SL sites: tom lista');
  }
  await cachePut(
    cacheKey,
    new Response(JSON.stringify(compact), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' },
    }),
    context
  );
  return compact;
}

/** Trafiklab-hållplats → SL-site-id (eller null). Samma namn vinner, annars närmast. */
async function findSlSite(stopId, name, coords, context) {
  const cacheKey = new Request(`https://cache.alltiditid.se/sl/site-v1/${encodeURIComponent(stopId)}`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return (await cached.json()).site;
    } catch {
      // Slå upp igen
    }
  }
  if (!coords) return null;
  const sites = await fetchSlSites(context);
  const wanted = slNameKey(name);
  let best = null;
  for (const [id, siteName, lat, lon] of sites) {
    const dist = distanceMeters(coords.lat, coords.lon, lat, lon);
    if (dist > SL_SITE_MAX_METERS) continue;
    // Samma namn räknas som 300 m närmare, så att "Gullmarsplan" slår en busshållplats intill.
    const score = dist - (wanted && slNameKey(siteName) === wanted ? 300 : 0);
    if (!best || score < best.score) best = { id, score };
  }
  const site = best ? best.id : null;
  await cachePut(
    cacheKey,
    new Response(JSON.stringify({ site }), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${site ? 7 * 86400 : 86400}`,
      },
    }),
    context
  );
  return site;
}

/** SL:s avgångar som karta "linje|YYYY-MM-DDTHH:MM" → prognos. */
async function fetchSlUpdates(site) {
  const res = await upstreamFetch(`${SL_BASE}/sites/${encodeURIComponent(site)}/departures?forecast=${SL_FORECAST_MIN}`);
  if (!res.ok) throw new Error(`SL departures ${res.status}`);
  const data = await res.json();
  const updates = new Map();
  for (const dep of Array.isArray(data.departures) ? data.departures : []) {
    const designation = String(dep?.line?.designation || '').trim().toLowerCase();
    const scheduled = String(dep?.scheduled || '').slice(0, 16);
    if (!designation || !scheduled) continue;
    const display = String(dep.display || '').trim();
    const key = `${designation}|${scheduled}`;
    // T19 mot Hässelby och mot Hagsätra samma minut: oklart vilken, så ingen får SL:s läge.
    const towards = String(dep.destination || '').trim().toLowerCase();
    if (updates.has(key)) {
      const prev = updates.get(key);
      if (prev && prev._towards !== towards) updates.set(key, false);
      continue;
    }
    updates.set(key, {
      _towards: towards,
      // SL visar nedräkning ("Nu", "4 min") när de har en prognos och klockslag annars.
      hasRealtime: display !== '' && !/^\d{1,2}:\d{2}$/.test(display),
      expected: String(dep.expected || '').slice(0, 16),
      cancelled: String(dep.state || '').toUpperCase() === 'CANCELLED',
      // Stannar inte här (NOTCALLED/INHIBITED) eller ersatt av annat fordon (REPLACED).
      ...slStateFlags(dep),
      platform: String(dep?.stop_point?.designation || '').trim(),
      deviation: slDeviationText(dep.deviations),
      // Trängsel från SL själva (journey.passenger_level), utan GTFS-kvot.
      occupancy: slOccupancy(dep?.journey?.passenger_level ?? dep?.passenger_level),
    });
  }
  // Störningar för hela hållplatsen, med vilka linjer de gäller ("Gröna linjen: …").
  updates.disruptions = (Array.isArray(data.stop_deviations) ? data.stop_deviations : [])
    .map((dev) => ({
      text: String(dev?.message || '').trim(),
      importance: Number(dev?.importance_level ?? dev?.importance) || 9,
      designations: (dev?.scope?.lines || [])
        .map((l) => String(l?.designation || '').trim().toLowerCase())
        .filter(Boolean),
    }))
    .filter((dev) => dev.text);
  return updates;
}

// SL nekar med 429 när samma site frågas för ofta. Stockholm C är fyra hållplatser som
// alla pekar på samma SL-site, och flera besökare frågar samtidigt. Svaret delas därför
// i 25 s per site (även anrop som pågår), och efter ett 429 vilar siten i 30 s med det
// senaste svaret, om det är högst två minuter gammalt.
const SL_SHARE_MS = 25_000;
const SL_REST_MS = 30_000;
const SL_STALE_MS = 120_000;
const slShared = new Map();

export async function slUpdatesCached(site, fetcher = fetchSlUpdates, now = Date.now()) {
  const hit = slShared.get(site);
  if (hit && hit.promise && now - hit.at < SL_SHARE_MS) return hit.promise;
  const usable = hit && hit.value && now - hit.valueAt < SL_STALE_MS ? hit.value : null;
  if (hit && hit.restUntil > now) {
    if (usable) return usable;
    throw new Error('SL vilar efter 429');
  }
  if (slShared.size > 400) slShared.clear();
  const promise = fetcher(site);
  slShared.set(site, { at: now, promise, value: hit?.value, valueAt: hit?.valueAt || 0, restUntil: 0 });
  try {
    const value = await promise;
    slShared.set(site, { at: now, promise, value, valueAt: now, restUntil: 0 });
    return value;
  } catch (err) {
    const rest = /\b429\b/.test(String(err && err.message));
    slShared.set(site, { at: 0, promise: null, value: hit?.value, valueAt: hit?.valueAt || 0, restUntil: rest ? now + SL_REST_MS : 0 });
    if (usable) return usable;
    throw err;
  }
}

/** Bara för tester: töm det delade SL-minnet. */
export function resetSlShared() {
  slShared.clear();
}

/** SL:s avvikelser på en avgång, den viktigaste först (lägre importance_level = viktigare). */
function slDeviationText(deviations) {
  if (!Array.isArray(deviations)) return '';
  return deviations
    .filter((d) => d && d.message)
    .sort((a, b) => (Number(a.importance_level ?? a.importance) || 9) - (Number(b.importance_level ?? b.importance) || 9))
    .map((d) => String(d.message).trim())
    .slice(0, 1)
    .join('');
}

/**
 * SL:s övriga lägen på en avgång (state och journey.prediction_state). Värdena enligt SL:s
 * dokumentation; okända värden ger inget.
 */
export function slStateFlags(dep) {
  const state = String((dep && dep.state) || '').toUpperCase();
  const prediction = String((dep && dep.journey && dep.journey.prediction_state) || '').toUpperCase();
  const out = {};
  if (state === 'NOTCALLED' || state === 'INHIBITED') out.skips = true;
  if (state === 'REPLACED') out.replaced = true;
  if (prediction && prediction !== 'NORMAL' && /UNRELIABLE|LOST|UNCERTAIN|INACCURATE/.test(prediction)) out.uncertain = true;
  return out;
}

/** SL:s passenger_level ("MANY_SEATS_AVAILABLE", "STANDING_PASSENGERS" …) → 'seats' | 'few' | 'full'. */
export function slOccupancy(level) {
  const v = String(level || '').toUpperCase();
  if (!v || /UNKNOWN|NO_DATA|NOT_/.test(v)) return '';
  if (/EMPTY|MANY_SEATS|LOW/.test(v)) return 'seats';
  if (/FEW_SEATS|MEDIUM|MODERATE/.test(v)) return 'few';
  if (/STANDING|CRUSHED|FULL|HIGH/.test(v)) return 'full';
  return '';
}

/** Lägger SL:s prognos på en SL-avgång som saknar realtid hos Trafiklab. */
/**
 * Går SL:s avgång och Trafiklabs rad åt samma håll? Bara ett tydligt nej räknas: saknas ett
 * av målen, eller delar de början av något ord, antas samma håll.
 */
export function sameDirection(a, b) {
  const words = (t) =>
    String(t || '')
      .toLowerCase()
      .split(/[^a-zåäöéü0-9]+/)
      .filter((w) => w.length >= 3 && !/^(via|mot|central|station)$/.test(w));
  const x = words(a);
  const y = words(b);
  if (x.length === 0 || y.length === 0) return true;
  return x.some((w) => y.some((v) => w.slice(0, 4) === v.slice(0, 4)));
}

function applySl(departure, updates) {
  if (!updates || updates.size === 0 || !isSlDeparture(departure)) return departure;
  const des = String(departure._designation || '').trim().toLowerCase();
  const found = des ? updates.get(`${des}|${departure._scheduledLocal}`) : null;
  if (!found) return departure;
  // Samma linje och minut men åt andra hållet: inte samma tur (backendpanelen runda 2).
  if (!sameDirection(found._towards, departure.destination)) return departure;
  if (found.occupancy && !departure.occupancy) departure = { ...departure, occupancy: found.occupancy };
  const match = found;
  // Har Trafiklab redan realtid behålls deras tider; SL bidrar bara med avvikelsetext.
  if (departure.hasRealtime) {
    return match.deviation && !departure.deviation
      ? { ...departure, deviation: match.deviation, _deviationFrom: 'SL' }
      : departure;
  }

  const result = { ...departure };
  if (match.deviation && !result.deviation) {
    result.deviation = match.deviation;
    result._deviationFrom = 'SL';
  }
  // Stannar inte vid hållplatsen: som inställd här, med förklaring på raden.
  if (match.skips) {
    result.status = 'cancelled';
    result.hasRealtime = true;
    result.deviation = [result.deviation, 'Stannar inte här'].filter(Boolean).join(' • ');
    return result;
  }
  if (match.replaced) result.deviation = [result.deviation, 'Ersatt av annat fordon'].filter(Boolean).join(' • ');
  if (match.uncertain) result.prelim = true;
  if (match.platform && !result.track) result.track = trackLabelFor(match.platform, departure.transportMode);
  if (match.cancelled) {
    result.status = 'cancelled';
    result.hasRealtime = true;
    result.newTime = '';
    result.delayMinutes = 0;
    result.estimatedTime = result.scheduledTime;
    return result;
  }
  if (!match.hasRealtime) return result;
  const offset = minutesBetweenLocal(departure._scheduledLocal, match.expected);
  if (offset === null) return result;
  result.hasRealtime = true;
  result._offsetMin = offset;
  if (offset > 0) {
    result.status = 'delayed';
    result.delayMinutes = offset;
    result.newTime = match.expected.slice(11, 16);
    result.estimatedTime = result.newTime;
  } else {
    result.status = 'on-time';
    result.newTime = '';
    result.delayMinutes = 0;
  }
  return result;
}

/** Så länge får SL:s och Västtrafiks tillägg ta per hållplats innan tavlan visas utan dem. */
const OVERLAY_BUDGET_MS = 3000;

/** Löftet, eller reserven om det inte hunnit inom ms (eller felat). onLate anropas då. Testad. */
export function withBudget(promise, ms, fallback, onLate = () => {}) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => {
      onLate();
      resolve(fallback);
    }, ms);
  });
  return Promise.race([
    Promise.resolve(promise).then(
      (v) => v,
      () => {
        onLate();
        return fallback;
      }
    ),
    late,
  ]).finally(() => clearTimeout(timer));
}

async function overlaySl(board, fallbackName, direction, context) {
  const none = { departures: board.departures, disruptions: [] };
  // SL:s API har bara avgångar, inte ankomster.
  if (direction === 'arrivals') return none;
  if (!board.departures.some((d) => isSlDeparture(d))) return none;
  try {
    const coords = board.departures.find((d) => isSlDeparture(d) && d._coords)?._coords || null;
    const site = await findSlSite(board.stopId, board.stopName || fallbackName, coords, context);
    if (!site) return none;
    const updates = await slUpdatesCached(site);
    const departures = board.departures.map((d) => applySl(d, updates));
    // Hållplatsens störningar, bara för linjer som faktiskt går här.
    const disruptions = (updates.disruptions || [])
      .map((dev) => ({
        text: dev.text,
        from: 'SL',
        importance: dev.importance,
        lines: Array.from(
          new Set(
            departures
              .filter((d) => dev.designations.includes(String(d._designation || '').trim().toLowerCase()))
              .map((d) => d.line)
          )
        ),
      }))
      .filter((dev) => dev.lines.length > 0);
    return { departures, disruptions };
  } catch {
    // Utan SL-data visas Trafiklabs uppgifter som förut.
    return none;
  }
}

async function overlayVasttrafik(keys, board, fallbackName, direction, context) {
  const diag = { stopId: board.stopId, status: 'ej använd' };
  const needs = board.departures.some((d) => isVasttrafikDeparture(d) && !d.hasRealtime);
  if (!needs) return { departures: board.departures, diag };
  if (!keys.vasttrafikKey || !keys.vasttrafikSecret) {
    diag.status = 'nycklar saknas';
    return { departures: board.departures, diag };
  }
  try {
    const coords =
      board.departures.find((d) => isVasttrafikDeparture(d) && d._coords)?._coords || null;
    const updates = await fetchVasttrafikUpdates(
      keys,
      board.stopId,
      [board.stopName, fallbackName].filter(Boolean),
      coords,
      direction,
      context,
      diag
    );
    const departures = board.departures.map((d) => applyVasttrafik(d, updates));
    diag.matched = departures.filter((d) => isVasttrafikDeparture(d) && d.hasRealtime).length;
    return { departures, diag };
  } catch (err) {
    diag.status = 'fel';
    diag.message = String((err && err.message) || err);
    return { departures: board.departures, diag };
  }
}

/**
 * Försening räknas från så här många minuter. Tåg visas från första minuten, som på
 * stationsskyltarna. Buss, spårvagn, tunnelbana och båt först från 3 minuter, annars
 * blir nästan varje SL-buss "försenad" av en minut. Nedräkningen visar ändå den
 * verkliga tiden.
 */
const DELAY_THRESHOLD_RAIL_MIN = 1;
const DELAY_THRESHOLD_OTHER_MIN = 3;
/** Så många minuter före tidtabell märks avgången "tidig" (tåg respektive övrigt). */
const EARLY_THRESHOLD_RAIL_MIN = 1;
const EARLY_THRESHOLD_OTHER_MIN = 2;

/** Tar bort tomma fält (viaStops: [], deviation: "" …) som annars skickas på varje rad. */
function compactDeparture(d) {
  const out = {};
  for (const [key, value] of Object.entries(d)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    if ((key === 'delayMinutes' || key === 'earlyMinutes') && !value) continue;
    out[key] = value;
  }
  return out;
}

/** Sätter expectedAt, tar bort småförseningar och märker tidiga avgångar. */
function finalizeTiming(d) {
  const rail = d.transportMode === 'train' || d.transportMode === 'commuter';
  const cancelled = d.status === 'cancelled';
  const offset = cancelled
    ? 0
    : typeof d._offsetMin === 'number'
    ? d._offsetMin
    : d.status === 'delayed'
    ? d.delayMinutes || 0
    : 0;
  // Förväntad tid i svensk lokal tid, så att klienten räknar ner rätt och döljer det som gått.
  const expectedAt = addMinutesLocal(d._scheduledLocal, offset) || undefined;
  const expectedClock = expectedAt ? expectedAt.slice(11, 16) : '';
  const result = { ...d, expectedAt };

  // En försening visar alltid samma minut som nedräkningen räknar mot.
  if (result.status === 'delayed' && expectedClock && offset > 0) {
    result.newTime = expectedClock;
    result.estimatedTime = expectedClock;
    result.delayMinutes = offset;
  }

  const threshold = rail ? DELAY_THRESHOLD_RAIL_MIN : DELAY_THRESHOLD_OTHER_MIN;
  if (result.status === 'delayed' && offset < threshold) {
    result.status = 'on-time';
    result.newTime = '';
    result.delayMinutes = 0;
    result.estimatedTime = expectedClock || result.scheduledTime;
  }
  // Klocktiden följer prognosen, så att den stämmer med nedräkningen.
  if (!cancelled && result.status === 'on-time' && expectedClock) result.estimatedTime = expectedClock;
  if (!cancelled && result.status === 'on-time' && offset <= -(rail ? EARLY_THRESHOLD_RAIL_MIN : EARLY_THRESHOLD_OTHER_MIN) && expectedClock) {
    result.earlyMinutes = -offset;
    result.estimatedTime = expectedClock;
  }
  return result;
}

/** Avvikelser som hör till en enda tur och stannar på raden. */
// Spårändrat, preliminär tid och liknande är upplysningar om en tur, inte störningar.
// "Kort tåg, Dörr 2-13" är var man ska stå, inte en störning (UX-revisionen, fynd 6).
const ROW_ONLY_DEVIATION = /^(ersättningsbuss|ersättningstaxi|påstigning ej|avstigning ej|planerad ny tid|kort tåg|långt tåg|dubbelt tåg|går inte hela vägen|inställd|spårändrat|ändrat spår|prel\.? tid|preliminär tid|ny tid saknas|inväntar avgång|inväntar ankomst|inväntar anslutning|väntar på anslutning|stannar inte här|ersatt av annat fordon|främre delen|bakre delen|obligatorisk platsbokning)/i;
const MAX_DISRUPTIONS = 4;

/**
 * A4: en störning som står på flera rader ("Förseningar och inställda avgångar" på
 * varje 17, 18 och 19) flyttas till en ruta överst med de linjer den gäller. Det som
 * bara gäller en tur ("Går inte hela vägen", "Kort tåg" på ett tåg) står kvar på raden.
 */
function groupDisruptions(departures, stopDisruptions = []) {
  const byText = new Map();
  for (const d of departures) {
    for (const part of String(d.deviation || '').split(' • ').map((x) => x.trim()).filter(Boolean)) {
      if (ROW_ONLY_DEVIATION.test(part)) continue;
      const entry = byText.get(part) || { text: part, lines: new Set(), from: new Set(), rows: 0, importance: 5, onRows: true };
      entry.lines.add(d.line);
      if (d._from) entry.from.add(d._from);
      entry.rows += 1;
      byText.set(part, entry);
    }
  }
  for (const dev of stopDisruptions) {
    const entry = byText.get(dev.text) || { text: dev.text, lines: new Set(), from: new Set(), rows: 2, importance: dev.importance, onRows: false };
    for (const line of dev.lines) entry.lines.add(line);
    if (dev.from) entry.from.add(dev.from);
    entry.rows = Math.max(entry.rows, 2);
    entry.importance = Math.min(entry.importance, dev.importance);
    byText.set(dev.text, entry);
  }
  const shared = new Set(Array.from(byText.values()).filter((e) => e.rows >= 2).map((e) => e.text));
  const disruptions = Array.from(byText.values())
    // En rubrik utan händelse ("Buss", "NE Terminalen" från Västtrafik) är ingen störning (fynd 10).
    .filter((e) => shared.has(e.text) && saysSomething(e.text))
    // Det som syns på avgångarna just nu först, sedan hållplatsens allmänna information.
    .sort((a, b) => Number(b.onRows) - Number(a.onRows) || a.importance - b.importance || b.rows - a.rows)
    .slice(0, MAX_DISRUPTIONS)
    .map((e) => ({
      text: e.text,
      lines: Array.from(e.lines).sort(compareLines),
      // Vem som skrivit texten ("SL", "Västtrafik"), så att "vår trygghetscentral" inte läses som vår.
      ...(e.from.size ? { from: Array.from(e.from).join(', ') } : {}),
    }));
  const outDepartures = departures.map(({ _from, ...d }) => {
    if (!d.deviation) return d;
    const rest = String(d.deviation)
      .split(' • ')
      .map((x) => x.trim())
      .filter((x) => x && !shared.has(x));
    return { ...d, deviation: rest.join(' • ') || undefined };
  });
  return { departures: outDepartures, disruptions };
}

/** "Gröna linjen 17" < "Gröna linjen 18" < "Buss 4" < "Buss 160", numeriskt inom samma namn. */
function compareLines(a, b) {
  const ma = /^(.*?)(\d+)\D*$/.exec(a);
  const mb = /^(.*?)(\d+)\D*$/.exec(b);
  if (ma && mb && ma[1] === mb[1]) return Number(ma[2]) - Number(mb[2]);
  return a.localeCompare(b, 'sv');
}

/**
 * Förseningshistoriken skrevs vid varje hämtning av en tavla, en rad per tur som går nu.
 * D1:s gratisnivå är 100 000 skrivna rader per dygn, så samma tur skrivs nu bara om när
 * förseningen eller statusen ändrats, eller efter 5 minuter. Gäller per instans.
 */
const HISTORY_REWRITE_MS = 5 * 60_000;
const historySeen = new Map();

export function unsavedHistoryRows(rows, now = Date.now()) {
  const out = [];
  for (const r of rows) {
    const sig = `${r.delay_min}|${r.status}|${r.expected_at}`;
    const prev = historySeen.get(r.trip_key);
    if (prev && prev.sig === sig && now - prev.at < HISTORY_REWRITE_MS) continue;
    historySeen.set(r.trip_key, { sig, at: now });
    out.push(r);
  }
  if (historySeen.size > 5000) {
    for (const [k, v] of historySeen) if (now - v.at > HISTORY_REWRITE_MS) historySeen.delete(k);
  }
  return out;
}

async function handleBoard(url, keys, context) {
  const stopParam = url.searchParams.get('stopId') || '740000001';
  // Vägfärjornas färjelägen har egen källa (Trafikverket).
  if (stopParam.startsWith(FERRY_PREFIX)) return await handleFerryBoard(url, keys);
  // Utlandsfärjornas hamnar i Finland och på Åland har egen källa (Digitraffic).
  if (stopParam.startsWith(SEA_PREFIX)) return await handleSeaBoard(url, context);
  if (stopParam.startsWith(SWEDISH_PORT_PREFIX)) return await handleSwedishFerryBoard(url, context);
  const clientStopName = url.searchParams.get('stopName') || '';
  const mode = url.searchParams.get('mode') || 'all';
  const direction = url.searchParams.get('direction') === 'arrivals' ? 'arrivals' : 'departures';

  // stopId kan vara flera id:n separerade med komma, t.ex. Göteborg C =
  // järnvägsstationen + spårvagnshållplatserna + bussterminalen.
  const stopIds = Array.from(
    new Set(
      stopParam
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean)
    )
  ).slice(0, MAX_COMBINED_STOPS);
  const combined = stopIds.length > 1;

  const atParam = url.searchParams.get('time') || '';
  const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(atParam) ? atParam : '';
  const results = await Promise.all(stopIds.map((id) => fetchOneBoard(keys, id, direction, at, context)));
  const boards = results.filter((b) => !b.error);
  if (boards.length === 0) {
    // Aldrig råa tekniska fel ("Unexpected token '<'") till resenären.
    return jsonResponse({ error: 'Kunde inte hämta trafikinformation just nu.' }, 502);
  }

  // Västtrafik per hållplats (varje del har sitt eget hållplatsområde hos Västtrafik).
  // Hållplatserna körs samtidigt, och varje tillägg får högst OVERLAY_BUDGET_MS: en SL- eller
  // Västtrafik-källa som hänger ska inte hålla tavlan i 30 s (backendpanelen runda 2, punkt 16).
  let all = [];
  const stopDisruptions = [];
  const lateOverlays = new Set();
  const overlaid = await Promise.all(
    boards.map(async (board) => {
      const vt = await withBudget(
        overlayVasttrafik(keys, board, combined ? '' : clientStopName, direction, context),
        OVERLAY_BUDGET_MS,
        { departures: board.departures },
        () => lateOverlays.add('Västtrafik')
      );
      const sl = await withBudget(
        overlaySl({ ...board, departures: vt.departures }, combined ? '' : clientStopName, direction, context),
        OVERLAY_BUDGET_MS,
        { departures: vt.departures, disruptions: [] },
        () => lateOverlays.add('SL')
      );
      return { board, departures: sl.departures, slDisruptions: sl.disruptions || [] };
    })
  );
  for (const { board, departures, slDisruptions } of overlaid) {
    stopDisruptions.push(...slDisruptions);
    // Störningar på själva hållplatsen från Trafiklab (flyttad hållplats, hiss ur funktion),
    // som annars bara syns om en avgång bär dem (backendpanelen A4).
    for (const text of board.stopAlerts || []) {
      stopDisruptions.push({ text, lines: [], from: '', importance: 4 });
    }
    const label = combined ? shortStopLabel(board.stopName) : '';
    // Stationen att slå upp hos Trafikverket: varje del för sig i en sammanslagen tavla
    // (t.ex. Arlanda C, Arlanda Södra och Arlanda Norra), annars namnet från klienten.
    const tvStation = combined ? board.stopName : clientStopName || board.stopName;
    all = all.concat(
      departures.map((d) =>
        combined
          ? { ...d, id: `${board.stopId}-${d.id}`, stopLabel: label, _tvStation: tvStation }
          : { ...d, _tvStation: tvStation }
      )
    );
  }

  if (combined) {
    all.sort((a, b) =>
      String(a._scheduledLocal || '').localeCompare(String(b._scheduledLocal || ''))
    );
  }

  // Trafikverket för tågen, en uppslagning per station.
  const trainsByStation = new Map();
  for (const d of all) {
    if (d.transportMode !== 'train' && d.transportMode !== 'commuter') continue;
    const list = trainsByStation.get(d._tvStation) || [];
    list.push(...(d._trainCandidates || []));
    trainsByStation.set(d._tvStation, list);
  }
  // Trafikverkets tre frågor (tidsuppdateringar, störningar, saknade tåg) hänger inte på
  // varandra: de körs samtidigt, så att tavlan väntar på den långsammaste, inte summan.
  const tvByStation = new Map();
  const updatesDone = keys.trafikverket
    ? Promise.all(
        Array.from(trainsByStation, async ([station, numbers]) => {
          tvByStation.set(
            station,
            await fetchTrafikverketStationUpdates(keys.trafikverket, station, numbers, direction, context)
          );
        })
      )
    : Promise.resolve();

  // Störningar på järnvägen vid stationen (signalfel, banarbeten), från Trafikverket. Får aldrig stoppa tavlan.
  const messagesDone = (async () => {
    if (!(keys.trafikverket && trainsByStation.size > 0 && (mode === 'all' || mode === 'train' || mode === 'commuter'))) return;
    try {
      const [stations, messages, notices] = await Promise.all([
        fetchTrafikverketStations(keys.trafikverket, context),
        fetchTrainMessages(keys.trafikverket, context),
        fetchStationMessages(keys.trafikverket, context).catch(() => []),
      ]);
      const seenMsg = new Set();
      for (const station of trainsByStation.keys()) {
        const sig = findLocationSignature(stations, station);
        for (const m of messagesForStation(messages, sig)) {
          if (seenMsg.has(m.id)) continue;
          seenMsg.add(m.id);
          stopDisruptions.push({ text: m.text, lines: ['Tåg'], from: 'Trafikverket', importance: 3 });
        }
        // Stationsskärmen: hiss ur funktion, avstängt spår, ersättningsbussar från läge X.
        for (const n of noticesForStation(notices, sig)) {
          if (seenMsg.has(n.id)) continue;
          seenMsg.add(n.id);
          stopDisruptions.push({ text: n.text, lines: ['Tåg'], from: 'Trafikverket', importance: 4 });
        }
      }
    } catch {
      // Tavlan utan järnvägsstörningar.
    }
  })();

  // Tåg som Trafiklab saknar (stående tåg, tåg mer än en timme fram), från Trafikverket.
  const missingDone = (async () => {
    if (!(keys.trafikverket && (mode === 'all' || mode === 'train'))) return [];
    // Tavla för en vald tid: "står kvar"-tågen gäller nu, inte då (backendpanelen runda 2).
    if (at) return [];
    // Bara tågrader: buss 537 ska inte gömma tåg 537 (buggpanelen).
    const known = all
      .filter((d) => d.transportMode === 'train' || d.transportMode === 'commuter')
      .flatMap((d) => (d._trainCandidates || []).map((n) => String(n || '').trim()));
    // Bara stationer som har tågrader: en busshållplats bredvid en station ska inte få tågen
    // (Halmstad busstation → Halmstad C). En helt tom tavla provar namnet som förut.
    const tvStations = Array.from(
      new Set(all.filter((d) => d.transportMode === 'train' || d.transportMode === 'commuter').map((d) => d._tvStation).filter(Boolean))
    );
    if (tvStations.length === 0 && all.length > 0) return [];
    if (tvStations.length === 0) tvStations.push(url.searchParams.get('stopName') || '');
    return (
      await Promise.all(
        tvStations.slice(0, 4).map((st) => trafikverketMissing(keys.trafikverket, st, direction, known, context))
      )
    ).flat();
  })();

  const [, , extra] = await Promise.all([updatesDone, messagesDone, missingDone]);
  {
    const seen = new Set();
    for (const d of dropRenumbered(extra, all)) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      all.push(d);
    }
  }

  // Samma tåg från två av stationens hållplatser blir en rad (lib/trains.mjs).
  const timed = mergeSameTrains(
    all
      .filter((d) => mode === 'all' || d.transportMode === mode)
      .map((d) => applyTrafikverket(d, tvByStation.get(d._tvStation) || new Map(), d._trainCandidates || []))
      .map(finalizeTiming)
  )
    // Det som går först står först: sortera på förväntad tid, sedan ordinarie.
    .sort(
      (a, b) =>
        String(a.expectedAt || a._scheduledLocal || '').localeCompare(String(b.expectedAt || b._scheduledLocal || '')) ||
        String(a._scheduledLocal || '').localeCompare(String(b._scheduledLocal || ''))
    );

  // Trängsel ombord, för operatörer som skickar den i GTFS Realtime. Får aldrig stoppa tavlan.
  if (keys.gtfsRt && direction === 'departures') {
    try {
      const ops = Array.from(
        new Set(timed.filter((d) => d.tripId && d.status !== 'cancelled').map((d) => gtfsOperator({ name: d._agency })).filter(Boolean))
      ).slice(0, OCCUPANCY_MAX_OPERATORS);
      const byOp = new Map(
        await Promise.all(
          ops.map(async (op) => [op, await operatorPositions(keys.gtfsRt, op, context, { name: 'gtfsrt-tavla', limit: GTFS_RT_BOARD_LIMIT })])
        )
      );
      for (const d of timed) {
        if (!d.tripId) continue;
        const fix = byOp.get(gtfsOperator({ name: d._agency }))?.[d.tripId];
        const level = fix && freshFix(fix) ? occupancyLevel(fix[3]) : '';
        if (level) d.occupancy = level;
      }
    } catch {
      // Tavlan utan trängsel.
    }
  }

  // Överhoppade hållplatser hos de regionala bolagen (SL och Västtrafik har egna källor).
  if (keys.gtfsRt) {
    try {
      const ops = Array.from(
        new Set(
          timed
            .filter((d) => d.tripId && d._stopPointId && d.status !== 'cancelled')
            .map((d) => gtfsOperator({ name: d._agency }))
            .filter((op) => op && op !== 'sl' && op !== 'vt' && op !== 'flixbus')
        )
      ).slice(0, OCCUPANCY_MAX_OPERATORS);
      if (ops.length) {
        const byOp = new Map(await Promise.all(ops.map(async (op) => [op, await operatorSkips(keys.gtfsRt, op, context)])));
        for (const d of timed) {
          if (d.status === 'cancelled' || !skipsThisStop(d, byOp.get(gtfsOperator({ name: d._agency })))) continue;
          d.status = 'cancelled';
          d.delayMinutes = 0;
          d.newTime = '';
          d.deviation = ['Stannar inte här', d.deviation].filter(Boolean).join('. ');
        }
      }
    } catch {
      // Tavlan utan överhoppade hållplatser.
    }
  }

  // Hur sen varje tågavgång brukar vara (lib/trainStats.mjs). Får aldrig stoppa eller försena tavlan.
  if (direction === 'departures' && context?.env?.HISTORY && keys.trafikverket) {
    await withBudget(addTrainStats(timed, context.env.HISTORY, keys.trafikverket, context), TRAIN_STATS_BUDGET_MS, null);
  }

  // Förseningshistorik (lib/history.mjs): turer som går nu sparas i D1, efter svaret.
  const db = context && context.env ? context.env.HISTORY : null;
  if (db && direction === 'departures' && mode === 'all') {
    const nowIso = new Date().toISOString();
    const rows = historyRows({
      stopId: stopParam,
      stopName: url.searchParams.get('stopName') || '',
      source: boards[0].source,
      departures: timed,
      nowLocal: swedishDateTime(nowIso),
      seenAt: nowIso,
    });
    const fresh = unsavedHistoryRows(rows);
    if (fresh.length && context.waitUntil) context.waitUntil(saveHistory(db, fresh));
  }

  const departures = timed
    .map(
      ({ _trainCandidates, _stopPointId, _scheduledLocal, _agency, _designation, _coords, _tvStation, _offsetMin, _deviationFrom, ...rest }) => {
        const shown = rest.track ? { ...rest, track: trackText(rest.track, rest.transportMode) } : rest;
        if (shown.previousTrack && (!shown.track || trackText(shown.previousTrack, shown.transportMode) === shown.track)) delete shown.previousTrack;
        const out = compactDeparture(shown);
        // Avsändaren av avvikelsetexten, bara för störningsrutan (tas bort i groupDisruptions).
        const from = out.deviation ? _deviationFrom || senderLabel(_agency) : '';
        return from ? { ...out, _from: from } : out;
      }
    );

  // Hållplatsens läge, för "Annat sätt härifrån" (Uber-upphämtning och lånecyklar).
  const coords = timed.find((d) => d._coords)?._coords || boards.find((b) => b.coords)?.coords || null;
  // Vädervarningar från SMHI där hållplatsen ligger (gul, orange, röd). Får aldrig stoppa tavlan.
  if (coords && !at) {
    try {
      for (const w of warningsAt(await fetchWeatherWarnings(context), coords.lat, coords.lon)) {
        stopDisruptions.push({ text: w.text, lines: ['Väder'], from: 'SMHI', importance: 4 - w.level });
      }
    } catch {
      // Tavlan utan vädervarningar.
    }
  }
  // Regionala störningar för hela linjer (Skånetrafiken, UL m.fl.), för linjerna på tavlan eller
  // där hållplatsen nämns. Får aldrig stoppa tavlan.
  if (keys.gtfsRt && !at && direction === 'departures') {
    try {
      const ops = Array.from(new Set(timed.map((d) => gtfsOperator({ name: d._agency })).filter((op) => ALERT_OPERATORS.some((o) => o[0] === op)))).slice(0, 3);
      const lists = await Promise.all(ops.map((op) => operatorAlerts(keys.gtfsRt, op, context)));
      const stopWord = foldText(String(url.searchParams.get('stopName') || boards[0].stopName || '').replace(/\s+(c|central|centralstation|station|resecentrum|busstation|terminal)$/i, ''));
      const now = Date.now();
      for (const a of refreshPhase(lists.flat(), now)) {
        if (a.phase !== 'now') continue;
        const lines = Array.from(new Set(departures.filter((d) => lineMentioned(a.lines, d.line)).map((d) => d.line)));
        const hay = foldText(`${a.title} ${a.text}`);
        const named = stopWord.length >= 3 && new RegExp(`(^|[^a-z0-9])${stopWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(hay);
        if (!lines.length && !named) continue;
        const text = a.text ? `${a.title}. ${a.text}`.replace(/\.\.\s/, '. ').slice(0, 300) : a.title;
        stopDisruptions.push({ text, lines, from: a.from, importance: 5 - a.severity });
      }
    } catch {
      // Tavlan utan regionala störningar.
    }
  }
  const grouped = groupDisruptions(departures, stopDisruptions);
  // Tom realtid eller bara tidtabell överallt: ändras sällan, cacha längre.
  const timetableOnly = boards.every((b) => b.timetable);

  return jsonResponse(
    {
      departures: grouped.departures,
      ...(coords ? { stop: { lat: Math.round(coords.lat * 1e5) / 1e5, lon: Math.round(coords.lon * 1e5) / 1e5 } } : {}),
      ...(grouped.disruptions.length ? { disruptions: grouped.disruptions } : {}),
      source: boards[0].source,
      // Både realtid och tidtabell är tomma: tavlan är tom på riktigt, inte ett fel hos oss.
      ...(grouped.departures.length === 0 && boards.every((b) => b.timetableEmpty) ? { timetableEmpty: true } : {}),
      // En sparad tavla har sin egen tid och stale, så att appen visar "uppdateras inte".
      updatedAt: new Date(Math.min(Date.now(), ...boards.filter((b) => b.saved && b.savedAtMs).map((b) => b.savedAtMs))).toISOString(),
      ...(boards.some((b) => b.saved) ? { stale: true } : {}),
      ...(results.length !== boards.length
        ? { partial: results.filter((r) => r.error).map((r) => r.stopId) }
        : {}),
      // Tillägg som inte hann (SL, Västtrafik): tavlan visas med Trafiklabs tider i stället.
      ...(lateOverlays.size ? { overlaysLate: Array.from(lateOverlays) } : {}),
      // Ingen källa svarade: tavlan är den senast sparade (högst 20 min gammal).
      ...(boards.some((b) => b.saved) ? { saved: true } : {}),
    },
    200,
    // Saknas ett tillägg cachas tavlan kort, så att nästa besökare får det.
    { 'Cache-Control': `public, max-age=${lateOverlays.size || boards.some((b) => b.saved) ? 15 : timetableOnly ? TIMETABLE_CACHE_SECONDS : BOARD_CACHE_SECONDS}` }
  );
}

// ---------------------------------------------------------------------------
// Flyg från Swedavia (FlightInfo v2) och kötider i säkerhetskontrollen (WaitTime).
//
// Gratisprenumerationen hos Swedavia ger 10 000 anrop per månad, och när de är slut
// fungerar API:t inte resten av månaden (apideveloper.swedavia.se/faq). Det är oklart
// om gränsen gäller per API eller för FlightInfo och WaitTime tillsammans, så de två
// dygnsgränserna nedan räknas så att även summan håller sig under:
// (150 + 150 + 20) × 31 = 9 920 anrop per månad. De 20 är FlightInfo för kommande
// dagar, så att prognosen över kötiderna kan räkna avgångarna per timme.
//
// Ett anrop ger hela dagen för en flygplats och riktning, svaret cachas 5–30 minuter
// beroende på tid på dygnet (lib/flightRefresh.mjs)
// (kötiderna i 5) och delas av alla besökare, och anropen räknas per dygn i D1.
// Nås gränsen visas den senast hämtade tavlan.
// ---------------------------------------------------------------------------

const FLIGHT_STALE_SECONDS = 86400;
const FLIGHT_CALLS_PER_DAY = 150;
/** Dagväljarens kommande dagar har en egen dygnsgräns hos Swedavia (se handleSwedaviaDay). */
const FLIGHT_DAY_CALLS_PER_DAY = 40;
/** De tre närmaste dagarna hålls färskare (1 h) än dag 4–7 (6 h), som ändras sällan. */
const FLIGHT_NEAR_DAYS = 3;
const FLIGHT_NEAR_CACHE_SECONDS = 3600;
const FLIGHT_FAR_CACHE_SECONDS = 6 * 3600;
const WAIT_CACHE_SECONDS = 300;
// Summan av Swedavias dygnsgränser (tavlan 150 + köer 110 + prognos 20 + dagväljaren 40 = 320)
// ryms i gratisplanens 10 000 anrop i månaden även en månad med 31 dagar (320 × 31 = 9 920).
// Med 120 blev det 330 × 31 = 10 230, över gränsen (buggpanelen).
const WAIT_CALLS_PER_DAY = 110;
/** Körtider per dygn (Geoapify, 1 kredit var). Gratisplanen har 3 000 krediter som delas med adressökningen. */
const DRIVE_CALLS_PER_DAY = 1500;
const DRIVE_CACHE_SECONDS = 600;
/** Reserven utan nyckel: FOSSGIS OSRM-server (OpenStreetMap), måttlig användning. */
const OSRM_CALLS_PER_DAY = 1000;
/** Trafikverkets händelser och restider hämtas för hela landet högst så ofta, oavsett antal användare. */
const ROAD_CACHE_SECONDS = 120;
const FLIGHTCOUNT_CALLS_PER_DAY = 20;
/** Prognosen räknas om högst så här ofta per flygplats och datum. */
const FORECAST_CACHE_SECONDS = 1800;
/** När dygnets anrop är slut visas de senast sparade kötiderna, om de är så här färska. */
const WAIT_FALLBACK_MINUTES = 45;
const SWEDAVIA = 'https://api.swedavia.se';

/** Räknar ett anrop och svarar om det ryms i dygnets gräns. Utan D1 tillåts det. */
/** Hur ofta flygtavlan hämtas nu: tätare i rusning, glesare på natten (se lib/flightRefresh.mjs). */
async function flightRefreshSeconds(env) {
  const hour = Number(swedishDateTime(new Date().toISOString()).slice(11, 13));
  let used = null;
  try {
    const row = env && env.HISTORY
      ? await env.HISTORY.prepare('SELECT n FROM api_calls WHERE day = ?1 AND api = ?2')
          .bind(new Date().toISOString().slice(0, 10), 'swedavia-flightinfo')
          .first()
      : null;
    if (row) used = Number(row.n);
  } catch {
    used = null;
  }
  const now = new Date();
  const dayFraction = (now.getUTCHours() * 60 + now.getUTCMinutes()) / 1440;
  return flightCacheSeconds(Number.isFinite(hour) ? hour : 12, { used, limit: FLIGHT_CALLS_PER_DAY, dayFraction });
}

let apiCallsTableReady = false;
async function allowCall(env, api, limit) {
  const db = env && env.HISTORY;
  if (!db) return true;
  try {
    const day = new Date().toISOString().slice(0, 10);
    // Tabellen skapas en gång per instans, inte vid varje anrop (halverar D1-frågorna).
    if (!apiCallsTableReady) {
      await db
        .prepare('CREATE TABLE IF NOT EXISTS api_calls (day TEXT NOT NULL, api TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, api))')
        .run();
      apiCallsTableReady = true;
    }
    const row = await db
      .prepare('INSERT INTO api_calls (day, api, n) VALUES (?1, ?2, 1) ON CONFLICT (day, api) DO UPDATE SET n = n + 1 RETURNING n')
      .bind(day, api)
      .first();
    return !row || Number(row.n) <= limit;
  } catch {
    // D1 svarar inte (t.ex. slut på dygnets skrivningar): släpp inte igenom allt, utan räkna
    // i minnet och tillåt en tiondel av gränsen per instans, så att kvoterna hos Swedavia
    // och ResRobot inte rusar iväg. Swedavia har bara ~80 anrop över på månaden: där stängs
    // det helt (sparad tavla visas) tills D1 svarar igen.
    if (api.startsWith('swedavia')) return false;
    return allowInMemory(api, limit);
  }
}

const memoryCalls = new Map();

/** Reservräknare när D1 inte svarar: per instans och dygn, högst en tiondel av gränsen. */
export function allowInMemory(api, limit, day = new Date().toISOString().slice(0, 10)) {
  const key = `${day}|${api}`;
  const n = (memoryCalls.get(key) || 0) + 1;
  memoryCalls.set(key, n);
  if (memoryCalls.size > 200) {
    for (const k of memoryCalls.keys()) if (!k.startsWith(day)) memoryCalls.delete(k);
  }
  return n <= Math.max(1, Math.ceil(limit / 10));
}

// ---------------------------------------------------------------------------
// Övervakning (lib/health.mjs): varje anrop till en extern källa räknas i minnet
// och skrivs till D1 efter svaret, så att besökaren inte väntar på skrivningen.
// ---------------------------------------------------------------------------

/** Ej skrivna räknare: källa -> { calls, failures }. */
const pendingCounts = new Map();

/** Ej skrivna fel: "källa|orsak|sökväg" -> antal, så att man ser varför en källa fallerar. */
const pendingErrors = new Map();
/** Samma räknare per UTC-timme (tabellen upstream_hours), för hälsokontrollens timhinkar. */
const pendingHours = new Map();

/** Sökvägen utan id:n och nycklar, t.ex. /v1/sites/:n/departures. */
export function errorPath(url) {
  try {
    return new URL(String(url)).pathname.replace(/\d+/g, ':n').slice(0, 80);
  } catch {
    return '';
  }
}

function countUpstream(url, failed, reason = '') {
  const source = sourceOf(url);
  const c = pendingCounts.get(source) || { calls: 0, failures: 0 };
  c.calls += 1;
  if (failed) {
    c.failures += 1;
    const key = `${source}|${reason}|${errorPath(url)}`;
    pendingErrors.set(key, (pendingErrors.get(key) || 0) + 1);
  }
  pendingCounts.set(source, c);
  const hourKey = `${new Date().toISOString().slice(0, 13)}|${source}`;
  const h = pendingHours.get(hourKey) || { calls: 0, failures: 0 };
  h.calls += 1;
  if (failed) h.failures += 1;
  pendingHours.set(hourKey, h);
}

/** Början av svaret, utan att läsa hela: första biten av en kopia. */
async function bodyHead(res) {
  try {
    const reader = res.clone().body?.getReader();
    if (!reader) return '';
    const { value } = await reader.read();
    reader.cancel().catch(() => {});
    return value ? new TextDecoder().decode(value.subarray(0, 600)) : '';
  } catch {
    return '';
  }
}

/**
 * ResRobot (Silver 200 000 anrop/30 dagar ≈ 6 600/dygn): varje anrop räknas, inte varje sökning.
 * Ett tak för allt och egna tak per sorts anrop, så att en robot som sveper "nära mig" inte tar
 * reseplanerarens anrop (backendpanelen 9 dec 2026).
 */
export const RESROBOT_CALLS_PER_DAY = 6000;
const RESROBOT_PART_LIMITS = {
  'resrobot-nara': 1500, // location.nearbystops
  'resrobot-sok': 2000, // location.name
  'resrobot-tavla': 1500, // departureBoard / arrivalBoard
};
export function resrobotPart(url) {
  const path = String(url || '');
  if (/\/location\.nearbystops/.test(path)) return 'resrobot-nara';
  if (/\/location\.name/.test(path)) return 'resrobot-sok';
  if (/\/(departure|arrival)Board/.test(path)) return 'resrobot-tavla';
  return '';
}

/** Bindningarna (D1) för upstreamFetch. Samma objekt för alla anrop i en instans. */
let requestEnv = null;

/** Längsta väntan på en extern källa när anropet inte sätter en egen gräns. */
const UPSTREAM_TIMEOUT_MS = 9000;

/** fetch som räknar anrop och fel per källa. */
async function upstreamFetch(input, init) {
  const url = typeof input === 'string' ? input : input && input.url;
  // Inget svar på 9 s räknas som fel, så att tavlan hinner falla tillbaka i stället för att snurra.
  const opts = init && init.signal ? init : { ...(init || {}), signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) };
  if (url && url.startsWith(RESROBOT_BASE) && requestEnv) {
    const part = resrobotPart(url);
    // Delkvoten först: ett anrop som den nekar ska inte äta av det gemensamma taket, annars
    // stänger en robot på "nära mig" ute reseplaneraren (veckosvepet 14 dec).
    const ok =
      (!part || (await allowCall(requestEnv, part, RESROBOT_PART_LIMITS[part]))) &&
      (await allowCall(requestEnv, 'resrobot', RESROBOT_CALLS_PER_DAY));
    // Taket nått: som ett 429 från ResRobot, så att varje anropare faller tillbaka som vid fel.
    if (!ok) return new Response(JSON.stringify({ error: 'dygnstak' }), { status: 429, headers: { 'Content-Type': 'application/json' } });
  }
  try {
    const res = await fetch(input, opts);
    // Trafikverket har en enda adress för allt, så skriv vilken objekttyp som inte godtogs.
    const label = res.status === 400 && url === TRAFIKVERKET_URL ? tvQueryLabel(init && init.body) : '';
    // 200 med tomt svar eller ett felobjekt räknas som fel (backendpanelen runda 2).
    const bad = res.status === 200 && (init?.method || 'GET') !== 'HEAD' ? badBody(res.headers?.get?.('content-type'), await bodyHead(res)) : '';
    if (bad) countUpstream(url, true, bad);
    else countUpstream(url, isFailure(res.status), label ? `400 ${label}`.slice(0, 60) : String(res.status));
    return res;
  } catch (err) {
    countUpstream(url, true, err && (err.name === 'AbortError' || err.name === 'TimeoutError') ? 'timeout' : 'nätfel');
    throw err;
  }
}

/** Skriver räknarna till D1. Misslyckas det tappas de, sajten påverkas inte. */
async function flushUpstreamCounts(env) {
  const db = env && env.HISTORY;
  if (!db || pendingCounts.size === 0) return;
  const rows = [...pendingCounts.entries()];
  pendingCounts.clear();
  const errors = [...pendingErrors.entries()];
  pendingErrors.clear();
  const hours = [...pendingHours.entries()];
  pendingHours.clear();
  try {
    const day = new Date().toISOString().slice(0, 10);
    await db
      .prepare('CREATE TABLE IF NOT EXISTS upstream_calls (day TEXT NOT NULL, source TEXT NOT NULL, calls INTEGER NOT NULL, failures INTEGER NOT NULL, PRIMARY KEY (day, source))')
      .run();
    const stmt = db.prepare(
      'INSERT INTO upstream_calls (day, source, calls, failures) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (day, source) DO UPDATE SET calls = calls + ?3, failures = failures + ?4'
    );
    await db.batch(rows.map(([source, c]) => stmt.bind(day, source, c.calls, c.failures)));
    if (hours.length) {
      await db
        .prepare('CREATE TABLE IF NOT EXISTS upstream_hours (hour TEXT NOT NULL, source TEXT NOT NULL, calls INTEGER NOT NULL, failures INTEGER NOT NULL, PRIMARY KEY (hour, source))')
        .run();
      const hourStmt = db.prepare(
        'INSERT INTO upstream_hours (hour, source, calls, failures) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (hour, source) DO UPDATE SET calls = calls + ?3, failures = failures + ?4'
      );
      await db.batch(
        hours.map(([key, c]) => {
          const [hour, source] = key.split('|');
          return hourStmt.bind(hour, source, c.calls, c.failures);
        })
      );
    }
    if (errors.length) {
      await db
        .prepare('CREATE TABLE IF NOT EXISTS upstream_errors (day TEXT NOT NULL, source TEXT NOT NULL, reason TEXT NOT NULL, path TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, source, reason, path))')
        .run();
      const errStmt = db.prepare(
        'INSERT INTO upstream_errors (day, source, reason, path, n) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (day, source, reason, path) DO UPDATE SET n = n + ?5'
      );
      await db.batch(
        errors.map(([key, n]) => {
          const [source, reason, path] = key.split('|');
          return errStmt.bind(day, source, reason, path, n);
        })
      );
    }
  } catch {
    // Räknarna är bara till för övervakningen.
  }
}

/** Dygnsgränserna i api_calls, så att hälsokontrollen kan se när en är nådd. */
const DAILY_LIMITS = {
  'swedavia-flightinfo': FLIGHT_CALLS_PER_DAY,
  'swedavia-waittime': WAIT_CALLS_PER_DAY,
  'swedavia-flightcount': FLIGHTCOUNT_CALLS_PER_DAY,
  'swedavia-flightdays': FLIGHT_DAY_CALLS_PER_DAY,
  'resrobot-plan': PLAN_CALLS_PER_DAY,
  resrobot: RESROBOT_CALLS_PER_DAY,
  ...RESROBOT_PART_LIMITS,
  'resrobot-tidtabell': TIMETABLE_FALLBACK_PER_DAY,
  places: PLACES_CALLS_PER_DAY,
  'geoapify-route': DRIVE_CALLS_PER_DAY,
  'osrm-route': OSRM_CALLS_PER_DAY,
  gtfsrt: GTFS_RT_DAILY_LIMIT,
  'gtfsrt-tavla': GTFS_RT_BOARD_LIMIT,
  'gtfsrt-turer': GTFS_RT_SKIP_LIMIT,
};

/**
 * Lägger dagens vanligaste felorsak per källa till larmtexten, t.ex.
 * "sl: 14 av 57 anrop i dag misslyckades. Vanligast: 503 på /v1/sites/:n/departures (9 st)."
 */
export function withErrorCauses(health, errorRows) {
  const top = new Map();
  for (const r of errorRows) {
    const prev = top.get(r.source);
    if (!prev || Number(r.n) > Number(prev.n)) top.set(r.source, r);
  }
  const problems = (health.problems || []).map((p) => {
    const source = p.split(':')[0];
    const r = top.get(source);
    return r ? `${p.replace(/\.$/, '')}. Vanligast: ${r.reason} på ${r.path} (${r.n} st).` : p;
  });
  return { ...health, problems, errorsToday: errorRows };
}

/**
 * Hälsokontroll: fel och kvotförbrukning per källa. Gör inga externa anrop och
 * kostar alltså ingen kvot. Svarar 503 när något behöver åtgärdas.
 */
async function handleHealth(env) {
  const db = env && env.HISTORY;
  if (!db) return jsonResponse({ ok: false, problems: ['D1-databasen HISTORY saknas, inget räknas.'] }, 503);
  try {
    await flushUpstreamCounts(env);
    const today = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
    let rows = [];
    let capped = [];
    // En tabell som inte finns än är inget fel, men en D1 som inte svarar är det: då står
    // kvotskydden på sina reservgränser och hälsan får inte säga ok (veckosvepet 14 dec).
    const readErrors = [];
    const noted = (e) => {
      if (!/no such table/i.test(String((e && e.message) || e))) readErrors.push(String((e && e.message) || e).slice(0, 120));
    };
    try {
      rows = (await db.prepare('SELECT day, source, calls, failures FROM upstream_calls WHERE day >= ?1').bind(from).all()).results || [];
    } catch (e) {
      // Tabellen skapas vid första räknade anropet.
      noted(e);
    }
    try {
      capped = (await db.prepare('SELECT day, api, n FROM api_calls WHERE day = ?1').bind(today).all()).results || [];
    } catch (e) {
      // Likaså.
      noted(e);
    }
    let errorRows = [];
    try {
      errorRows =
        (await db.prepare('SELECT source, reason, path, n FROM upstream_errors WHERE day = ?1 ORDER BY n DESC LIMIT 20').bind(today).all())
          .results || [];
    } catch {
      // Skapas vid första felet.
    }
    let hourRows = [];
    const nowHour = new Date().toISOString().slice(0, 13);
    try {
      const prev = new Date(Date.now() - 3600000).toISOString().slice(0, 13);
      hourRows = (await db.prepare('SELECT hour, source, calls, failures FROM upstream_hours WHERE hour >= ?1').bind(prev).all()).results || [];
      // Timhinkarna behövs bara ett par dygn.
      await db.prepare('DELETE FROM upstream_hours WHERE hour < ?1').bind(new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 13)).run();
    } catch {
      // Skapas vid första räknade anropet.
    }
    const daily = withErrorCauses(evaluateHealth(rows, today, capped, DAILY_LIMITS), errorRows);
    const hourly = evaluateHours(hourRows, nowHour);
    // Tågstatistiken (lib/trainStats.mjs) hämtas varje timme. Står den still försvinner dagar för gott,
    // eftersom Trafikverket bara sparar några dagar bakåt.
    let statsRow = null;
    try {
      statsRow = await db.prepare('SELECT MAX(at) AS at FROM train_hours_done').first();
    } catch {
      // Tabellen skapas vid första hämtningen.
    }
    const statsStuck = statsRow && statsRow.at && Date.now() - Date.parse(statsRow.at) > 24 * 3600_000;
    const extra = [...hourly, ...(statsStuck ? [`tågstatistik: ingen ny timme hämtad sedan ${statsRow.at.slice(0, 16)}.`] : []), ...(readErrors.length ? [`D1 svarar inte: ${readErrors[0]}`] : [])];
    const health = extra.length ? { ...daily, ok: false, problems: [...daily.problems, ...extra] } : daily;
    return jsonResponse({ ...health, checkedAt: new Date().toISOString() }, health.ok ? 200 : 503, {
      'Cache-Control': 'no-store',
    });
  } catch (err) {
    return jsonResponse({ ok: false, problems: [`Hälsokontrollen kunde inte läsa D1: ${String(err && err.message ? err.message : err).slice(0, 200)}`] }, 503);
  }
}

/**
 * Swedavia byter en av två nycklar var sjätte månad. Står den andra nyckeln i
 * SWEDAVIA_FLIGHTINFO_KEY_SECONDARY / SWEDAVIA_WAITTIME_KEY_SECONDARY prövas den en gång
 * när den första nekas (401/403), så att flyget inte tystnar när en nyckel går ut.
 */
export function swedaviaBackupKey(path, env, key) {
  const name = /^\/waittime/.test(path) ? 'SWEDAVIA_WAITTIME_KEY_SECONDARY' : 'SWEDAVIA_FLIGHTINFO_KEY_SECONDARY';
  const backup = env && env[name];
  return backup && backup !== key ? backup : '';
}

async function swedaviaGet(path, key) {
  const once = async (k) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      return await upstreamFetch(`${SWEDAVIA}${path}`, {
        headers: { 'Ocp-Apim-Subscription-Key': k, Accept: 'application/json', 'Cache-Control': 'no-cache' },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };
  let res = await once(key);
  const backup = res.status === 401 || res.status === 403 ? swedaviaBackupKey(path, requestEnv, key) : '';
  if (backup) res = await once(backup);
  if (!res.ok) throw new Error(`Swedavia ${res.status}`);
  // Även kroppen får en gräns: ett svar som droppar in byte för byte ska inte hänga tavlan.
  return await Promise.race([
    res.json(),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Swedavia timeout')), 10_000)),
  ]);
}

function cacheKeyFor(kind, ...parts) {
  return new Request(`https://alltiditid.se/__cache/${kind}/${parts.join('/')}`, { method: 'GET' });
}

/** Hur länge den sparade tavlan finns kvar som reserv (sekunder). */
const BOARD_SAVED_SECONDS = 6 * 60 * 60;

/**
 * Senast kända tavla när en ny inte gick att hämta, märkt stale: true och med sin
 * ursprungliga updatedAt, så att appen visar "Tavlan uppdateras inte just nu".
 * Avgångar som redan gått döljs av appen.
 */
async function savedBoardOr(savedKey, failed) {
  const saved = await cacheGet(savedKey);
  if (!saved) return failed;
  try {
    const body = await saved.json();
    return jsonResponse({ ...body, stale: true }, 200, { 'Cache-Control': 'public, max-age=30' });
  } catch {
    return failed;
  }
}

async function staleOr(staleKey, fallbackBody, status) {
  const stale = await cacheGet(staleKey);
  if (stale) {
    const body = await stale.json();
    return jsonResponse({ ...body, stale: true }, 200, { 'Cache-Control': 'public, max-age=60' });
  }
  return jsonResponse(fallbackBody, status);
}

async function handleFlights(url, env, context) {
  const airport = airportByIata(url.searchParams.get('airport'));
  if (!airport) return jsonResponse({ error: 'Okänd flygplats.' }, 400);
  const direction = url.searchParams.get('direction') === 'arrivals' ? 'arrivals' : 'departures';
  // En vald kommande dag (dagväljaren, upp till en vecka fram); annars den vanliga tavlan.
  const day = futureFlightDay(url.searchParams.get('date'), stockholmDay(Date.now()));
  if (airport.source === 'avinor') {
    return day ? handleAvinorDay(airport, direction, day, context) : handleAvinorFlights(airport, direction, context);
  }
  if (airport.source === 'hub') return handleHubFlights(airport, direction, day, url, env, context);
  const key = env && env.SWEDAVIA_FLIGHTINFO_KEY;
  if (!key) return jsonResponse({ error: 'Flygtiderna går inte att hämta just nu. Försök igen om en stund.' }, 503);
  if (day) return handleSwedaviaDay(airport, direction, day, key, env, context);

  const freshKey = cacheKeyFor('flyg', airport.iata, direction);
  const staleKey = cacheKeyFor('flyg-sparad', airport.iata, direction);
  const fresh = await cacheGet(freshKey);
  if (fresh) return fresh;

  // I dag hämtas vid varje uppdatering; morgondagen sparas en timme (LATER_DAY_CACHE_SECONDS),
  // så att det extra dygnet bara kostar ett anrop i timmen per tavla hos Swedavia.
  const [today, ...later] = datesToFetch(Date.now());
  // Samma sparade svar som dagväljaren använder (swedaviaDate), så att morgondagen inte hämtas två gånger.
  const dayKey = (date) => cacheKeyFor('flyg-utc', airport.iata, direction, date);
  const laterBodies = await Promise.all(
    later.map(async (date) => {
      const hit = await cacheGet(dayKey(date));
      if (!hit) return null;
      try {
        return await hit.json();
      } catch {
        return null;
      }
    })
  );
  const toFetch = [today, ...later.filter((_, i) => !laterBodies[i])];
  const failName = `swedavia-${airport.iata}-${direction}`;
  if (await failedRecently(failName)) return staleOr(staleKey, { error: 'Kunde inte hämta flygen från Swedavia just nu.' }, 502);
  for (const _ of toFetch) {
    if (!(await allowCall(env, 'swedavia-flightinfo', FLIGHT_CALLS_PER_DAY))) {
      return staleOr(staleKey, { error: 'Flygtiderna uppdateras igen senare.' }, 503);
    }
  }

  let bodies;
  try {
    const fetched = await Promise.all(
      toFetch.map((date) => swedaviaGet(`/flightinfo/v2/${airport.iata}/${direction}/${date}`, key))
    );
    // Ett svar utan flyglista (200 med fel) cachas inte som morgondagens tavla.
    if (!fetched.every(swedaviaHasFlights)) throw new Error('Swedavia svarade utan flyglista');
    for (let i = 1; i < toFetch.length; i++) {
      await cachePut(
        dayKey(toFetch[i]),
        new Response(JSON.stringify(fetched[i]), { headers: { 'Cache-Control': `max-age=${LATER_DAY_CACHE_SECONDS}` } }),
        context
      );
    }
    bodies = [...fetched, ...laterBodies.filter(Boolean)];
  } catch {
    await markFailed(failName, context);
    return staleOr(staleKey, { error: 'Kunde inte hämta flygen från Swedavia just nu.' }, 502);
  }

  if (direction === 'departures' && airport.waitTimes && env && env.HISTORY) {
    const all = bodies.flatMap((b) => pickField(b, 'Flights') || []).map((f) => normalizeFlight(f, direction)).filter(Boolean);
    const today = swedishDateTime(new Date().toISOString()).slice(0, 10);
    const log = logDepartures(env.HISTORY, airport.iata, today, countDepartures(all, today));
    if (context && context.waitUntil) context.waitUntil(log);
    else await log;
  }

  const updatedAt = new Date().toISOString();
  const body = {
    airport: airport.iata,
    airportName: airport.name,
    direction,
    flights: flightBoard(bodies, direction, swedishDateTime(updatedAt)),
    source: 'swedavia',
    updatedAt,
  };
  // Inga flyg alls på en svensk flygplats: troligen ett ändrat format hos Swedavia. Den sparade
  // tavlan visas i stället och skrivs inte över med en tom (backendpanelen runda 2).
  if (body.flights.length === 0 && bodies.some((b) => b && typeof b === 'object' && !pickField(b, 'Flights'))) {
    return staleOr(staleKey, { error: 'Flygtiderna gick inte att läsa just nu.' }, 502);
  }
  const small = AIRPORTS.filter((a) => a.hub === airport.iata);
  if (small.length) {
    // Flygen till och från de små flygplatserna, tre timmar bakåt: planet som lyfte från Arlanda
    // för en timme sedan är borta från Arlandas tavla men på väg till Torsby (handleHubFlights).
    const flights = flightBoard(bodies, direction, swedishDateTime(updatedAt), 180).filter((f) => small.some((a) => servesAirport(a, f)));
    await cachePut(
      cacheKeyFor('flyg-linjer', airport.iata, direction),
      jsonResponse({ flights, updatedAt }, 200, { 'Cache-Control': `public, max-age=${FLIGHT_STALE_SECONDS}` }),
      context
    );
  }
  const response = jsonResponse(body, 200, { 'Cache-Control': `public, max-age=${await flightRefreshSeconds(env)}` });
  await cachePut(freshKey, response.clone(), context);
  await cachePut(
    staleKey,
    jsonResponse(body, 200, { 'Cache-Control': `public, max-age=${FLIGHT_STALE_SECONDS}` }),
    context
  );
  return response;
}

/**
 * Kommande dagar hämtas med en egen dygnsgräns, så att dagväljaren aldrig tar anrop från
 * tavlan för i dag. Varje UTC-datum sparas 1 timme (dag 1–3) eller 6 timmar (dag 4–7)
 * och delas mellan dagarna.
 */

/** Har Swedavias svar en flyglista (även tom)? Ett 200 med bara ett fel har det inte. */
function swedaviaHasFlights(body) {
  return Boolean(body && typeof body === 'object' && Array.isArray(pickField(body, 'Flights')));
}

async function swedaviaDate(airport, direction, date, key, env, context) {
  const k = cacheKeyFor('flyg-utc', airport.iata, direction, date);
  const hit = await cacheGet(k);
  if (hit) {
    try {
      return await hit.json();
    } catch {
      // Hämta om.
    }
  }
  const savedKey = cacheKeyFor('flyg-utc-sparad', airport.iata, direction, date);
  let body;
  try {
    if (!(await allowCall(env, 'swedavia-flightdays', FLIGHT_DAY_CALLS_PER_DAY))) throw new Error('kvot');
    body = await swedaviaGet(`/flightinfo/v2/${airport.iata}/${direction}/${date}`, key);
    // 200 med ett fel i (ingen Flights-lista) sparas inte som en dag utan flyg (buggpanelen 28 dec 2026).
    if (!swedaviaHasFlights(body)) throw new Error('Swedavia svarade utan flyglista');
  } catch (err) {
    // Gränsen nådd eller Swedavia svarar inte: visa det senast hämtade svaret (upp till ett dygn).
    const saved = await cacheGet(savedKey);
    if (saved) return saved.json();
    throw err;
  }
  await cachePut(savedKey, new Response(JSON.stringify(body), { headers: { 'Cache-Control': `max-age=${FLIGHT_STALE_SECONDS}` } }), context);
  const ahead = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${stockholmDay(Date.now())}T12:00:00Z`)) / 86400000);
  const ttl = ahead <= FLIGHT_NEAR_DAYS ? FLIGHT_NEAR_CACHE_SECONDS : FLIGHT_FAR_CACHE_SECONDS;
  await cachePut(k, new Response(JSON.stringify(body), { headers: { 'Cache-Control': `max-age=${ttl}` } }), context);
  return body;
}

async function handleSwedaviaDay(airport, direction, day, key, env, context) {
  let bodies;
  try {
    bodies = await Promise.all(utcDatesForDay(day).map((d) => swedaviaDate(airport, direction, d, key, env, context)));
  } catch {
    return jsonResponse({ error: 'Flygen den dagen går inte att hämta just nu.' }, 503);
  }
  const flights = flightsOnDay(flightBoard(bodies, direction, swedishDateTime(new Date().toISOString())), day);
  return jsonResponse(
    { airport: airport.iata, airportName: airport.name, direction, date: day, flights, source: 'swedavia', updatedAt: new Date().toISOString() },
    200,
    { 'Cache-Control': 'public, max-age=900' }
  );
}

/**
 * En liten flygplats utan öppen tavla: navets tavla åt andra hållet, med samma cache och samma
 * dygnsgräns som när någon öppnar den, så att Torsby aldrig kostar egna anrop hos Swedavia.
 */
async function handleHubFlights(airport, direction, day, url, env, context) {
  const hub = airportByIata(airport.hub);
  const other = direction === 'arrivals' ? 'departures' : 'arrivals';
  const hubUrl = new URL(url);
  hubUrl.searchParams.set('airport', hub.iata);
  hubUrl.searchParams.set('direction', other);
  const res = await handleFlights(hubUrl, env, context);
  if (!res.ok) return res;
  const board = await res.json();
  let flights = board.flights;
  if (!day) {
    // Samma hämtning, men med de flyg som redan lyft från navet.
    const lines = await cacheGet(cacheKeyFor('flyg-linjer', hub.iata, other));
    const saved = lines ? await lines.json().catch(() => null) : null;
    if (saved && saved.updatedAt === board.updatedAt) flights = saved.flights;
  }
  return jsonResponse(
    {
      airport: airport.iata,
      airportName: airport.name,
      direction,
      ...(day ? { date: day } : {}),
      flights: hubBoard(airport, hub, direction, flights, swedishDateTime(new Date().toISOString())),
      source: 'hub',
      updatedAt: board.updatedAt,
      ...(board.stale ? { stale: true } : {}),
    },
    200,
    { 'Cache-Control': `public, max-age=${day ? 900 : 60}` }
  );
}

// Avinor: ingen nyckel och ingen kvot, men villkoren ber om högst ett anrop var 3:e
// minut och att vi cachar, så att besökarna aldrig frågar Avinor direkt.
const AVINOR_CACHE_SECONDS = 180;
/** Timmar framåt från Avinor (högst 744). 48 h täcker hela morgondagen även sent på kvällen. */
const AVINOR_HOURS_AHEAD = 48;
const AVINOR_NAMES_SECONDS = 24 * 3600;

async function avinorText(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await upstreamFetch(url, { headers: { Accept: 'application/xml' }, signal: controller.signal });
    if (!res.ok) throw new Error(`Avinor ${res.status}`);
    // Flödet är ofta iso-8859-1 (æ, ø, å); läs teckenkodningen från svaret eller XML-huvudet.
    const buf = await res.arrayBuffer();
    const head = new TextDecoder('latin1').decode(buf.slice(0, 200));
    const declared = /charset=([\w-]+)/i.exec(res.headers.get('content-type') || '') || /encoding="([\w-]+)"/i.exec(head);
    const enc = declared ? declared[1].toLowerCase() : 'utf-8';
    try {
      return new TextDecoder(enc).decode(buf);
    } catch {
      return new TextDecoder('utf-8').decode(buf);
    }
  } finally {
    clearTimeout(timer);
  }
}

/** Flygplats- och flygbolagsnamn från Avinor, cachade ett dygn. */
async function avinorNames(context) {
  const key = cacheKeyFor('avinor-namn-v1');
  const cached = await cacheGet(key);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Läs om.
    }
  }
  const [airportsXml, airlinesXml] = await Promise.all([
    avinorText(`${AVINOR_AIRPORT_NAMES}?shortname=Y`).catch(() => ''),
    avinorText(AVINOR_AIRLINE_NAMES).catch(() => ''),
  ]);
  const names = { airports: parseNames(airportsXml, 'airportName'), airlines: parseNames(airlinesXml, 'airlineName') };
  if (Object.keys(names.airports).length) {
    await cachePut(key, new Response(JSON.stringify(names), { headers: { 'Cache-Control': `max-age=${AVINOR_NAMES_SECONDS}` } }), context);
  }
  return names;
}

async function handleAvinorFlights(airport, direction, context) {
  const freshKey = cacheKeyFor('flyg', airport.iata, direction);
  const staleKey = cacheKeyFor('flyg-sparad', airport.iata, direction);
  const fresh = await cacheGet(freshKey);
  if (fresh) return fresh;
  let xml;
  let names;
  // Avinor vill ha högst ett anrop per 3 minuter: ett fel väntar lika länge innan nästa försök.
  const failName = `avinor-${airport.iata}-${direction}`;
  if (await failedRecently(failName)) return staleOr(staleKey, { error: 'Kunde inte hämta flygen från Avinor just nu.' }, 502);
  try {
    [xml, names] = await Promise.all([
      avinorText(`${AVINOR_FLIGHTS}?airport=${airport.iata}&direction=${direction === 'arrivals' ? 'A' : 'D'}&TimeFrom=1&TimeTo=${AVINOR_HOURS_AHEAD}`),
      avinorNames(context),
    ]);
  } catch {
    await markFailed(failName, context, AVINOR_CACHE_SECONDS);
    return staleOr(staleKey, { error: 'Kunde inte hämta flygen från Avinor just nu.' }, 502);
  }
  // 200 utan flygflöde (underhållssida): den sparade tavlan gäller, skrivs inte över med en tom.
  if (!/<flights\b/i.test(String(xml || ''))) {
    return staleOr(staleKey, { error: 'Flygtiderna gick inte att läsa just nu.' }, 502);
  }
  const body = {
    airport: airport.iata,
    airportName: airport.name,
    direction,
    flights: avinorBoard(xml, direction, swedishDateTime(new Date().toISOString()), names),
    source: 'avinor',
    updatedAt: new Date().toISOString(),
  };
  const response = jsonResponse(body, 200, { 'Cache-Control': `public, max-age=${AVINOR_CACHE_SECONDS}` });
  await cachePut(freshKey, response.clone(), context);
  await cachePut(staleKey, jsonResponse(body, 200, { 'Cache-Control': `public, max-age=${FLIGHT_STALE_SECONDS}` }), context);
  return response;
}

/** En vecka fram från Avinor (TimeTo högst 744 h), ett anrop per halvtimme och riktning. */
const AVINOR_WEEK_HOURS = 8 * 24;
const AVINOR_WEEK_CACHE_SECONDS = 1800;

async function handleAvinorDay(airport, direction, day, context) {
  const k = cacheKeyFor('flyg-vecka', airport.iata, direction);
  let body = null;
  const hit = await cacheGet(k);
  if (hit) {
    try {
      body = await hit.json();
    } catch {
      body = null;
    }
  }
  if (!body) {
    try {
      const [xml, names] = await Promise.all([
        avinorText(`${AVINOR_FLIGHTS}?airport=${airport.iata}&direction=${direction === 'arrivals' ? 'A' : 'D'}&TimeFrom=1&TimeTo=${AVINOR_WEEK_HOURS}`),
        avinorNames(context),
      ]);
      if (!/<flights\b/i.test(String(xml || ''))) throw new Error('Avinor svarade utan flygflöde');
      body = { flights: avinorBoard(xml, direction, swedishDateTime(new Date().toISOString()), names), updatedAt: new Date().toISOString() };
    } catch {
      return jsonResponse({ error: 'Kunde inte hämta flygen från Avinor just nu.' }, 502);
    }
    await cachePut(k, new Response(JSON.stringify(body), { headers: { 'Cache-Control': `max-age=${AVINOR_WEEK_CACHE_SECONDS}` } }), context);
  }
  return jsonResponse(
    { airport: airport.iata, airportName: airport.name, direction, date: day, flights: flightsOnDay(body.flights, day), source: 'avinor', updatedAt: body.updatedAt },
    200,
    { 'Cache-Control': 'public, max-age=900' }
  );
}

async function handleWaitTimes(url, env, context) {
  const airport = airportByIata(url.searchParams.get('airport'));
  if (!airport || !airport.waitTimes) return jsonResponse({ queues: [] }, 200, { 'Cache-Control': 'public, max-age=3600' });
  const key = env && env.SWEDAVIA_WAITTIME_KEY;
  if (!key) return jsonResponse({ queues: [], note: 'nyckel saknas' }, 200, { 'Cache-Control': 'public, max-age=300' });

  const freshKey = cacheKeyFor('koer', airport.iata);
  const fresh = await cacheGet(freshKey);
  if (fresh) return fresh;
  // Senaste sparade mätningen, när dygnets anrop är slut eller Swedavia felar.
  const savedQueues = async (note) => {
    const since = swedishDateTime(new Date(Date.now() - WAIT_FALLBACK_MINUTES * 60000).toISOString());
    const saved = await latestQueues(env && env.HISTORY, airport.iata, since);
    return jsonResponse(
      saved.length ? { airport: airport.iata, queues: saved, updatedAt: `${saved[0].at}`, saved: true } : { queues: [], ...(note ? { note } : {}) },
      200,
      { 'Cache-Control': 'public, max-age=60' }
    );
  };
  const failName = `swedavia-koer-${airport.iata}`;
  if (await failedRecently(failName)) return savedQueues('fel nyss');
  if (!(await allowCall(env, 'swedavia-waittime', WAIT_CALLS_PER_DAY))) return savedQueues('');
  let queues = [];
  let raw;
  try {
    raw = await swedaviaGet(`/waittimepublic/v2/airports/${airport.iata}`, key);
    queues = waitTimes(raw);
  } catch (err) {
    // Felet syns i svaret (utan nyckel), så att det går att felsöka. Nästa minut frågas inte Swedavia.
    await markFailed(failName, context);
    return savedQueues(String((err && err.message) || 'fel'));
  }
  if (queues.length === 0) {
    // Okänt format: visa nycklarna i svaret, inte värdena.
    const shape = Array.isArray(raw) ? `lista med ${raw.length}` : Object.keys(raw || {}).slice(0, 8).join(',');
    return jsonResponse({ queues: [], note: `tomt (${shape})` }, 200, { 'Cache-Control': 'public, max-age=60' });
  }
  const nowLocal = swedishDateTime(new Date().toISOString());
  const at = queues.map((q) => q.at).filter(Boolean).sort().pop() || nowLocal;
  const log = logQueues(env && env.HISTORY, airport.iata, queues, at);
  if (context && context.waitUntil) context.waitUntil(log);
  else await log;
  const response = jsonResponse(
    { airport: airport.iata, queues, updatedAt: new Date().toISOString() },
    200,
    { 'Cache-Control': `public, max-age=${WAIT_CACHE_SECONDS}` }
  );
  await cachePut(freshKey, response.clone(), context);
  return response;
}

const DAY_MS = 86400000;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/**
 * Typiska kötider per timme för ett datum (i dag och upp till sex dagar framåt), från
 * vår egen köhistorik, plus avgångar per timme den dagen jämfört med samma veckodag.
 */
async function handleQueueForecast(url, env, context) {
  const airport = airportByIata(url.searchParams.get('airport'));
  if (!airport || !airport.waitTimes) return jsonResponse({ error: 'Ingen köprognos för den flygplatsen.' }, 400);
  const today = swedishDateTime(new Date().toISOString()).slice(0, 10);
  const asked = String(url.searchParams.get('date') || '');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked >= today && asked <= addDays(today, 6) ? asked : today;

  const cacheKey = cacheKeyFor('koprognos-v1', airport.iata, date);
  const cached = await cacheGet(cacheKey);
  if (cached) return cached;

  const db = env && env.HISTORY;
  const [rows, depRowsBefore] = await Promise.all([
    queueRows(db, airport.iata, addDays(date, -365)),
    departureRows(db, airport.iata, addDays(date, -56), date),
  ]);
  let depRows = depRowsBefore;

  // Avgångarna en kommande dag finns inte i tavlan: hämta den dagen en gång.
  const key = env && env.SWEDAVIA_FLIGHTINFO_KEY;
  if (date > today && key && db && !depRows.some((r) => r.day === date)) {
    if (await allowCall(env, 'swedavia-flightcount', FLIGHTCOUNT_CALLS_PER_DAY)) {
      try {
        // FlightInfo tar datum i UTC; dagen före behövs för flyg strax efter midnatt.
        const bodies = await Promise.all(
          [addDays(date, -1), date].map((d) => swedaviaGet(`/flightinfo/v2/${airport.iata}/departures/${d}`, key))
        );
        const all = bodies.flatMap((b) => pickField(b, 'Flights') || []).map((f) => normalizeFlight(f, 'departures')).filter(Boolean);
        const counts = countDepartures(all, date);
        await logDepartures(db, airport.iata, date, counts);
        depRows = depRows.concat(counts.map((c) => ({ day: date, ...c })));
      } catch {
        // Utan avgångar visas bara köhistoriken.
      }
    }
  }

  const forecast = typicalDay(rows, date);
  const response = jsonResponse(
    {
      airport: airport.iata,
      ...forecast,
      departures: departuresByHour(depRows, date),
      historyDays: new Set(rows.map((r) => r.day)).size,
    },
    200,
    { 'Cache-Control': `public, max-age=${FORECAST_CACHE_SECONDS}` }
  );
  await cachePut(cacheKey, response.clone(), context);
  return response;
}

/** Händelserna som tas emot, och etiketterna som får följa med "funktion". */
const EVENT_NAMES = ['forsta_avgang', 'aterkommande', 'tittade_och_gick', 'byte_snabbt', 'sokavhopp', 'funktion', 'bevakning', 'flygflik', 'aktiva_dagar', 'kalla', 'anvandare', 'oppning', 'nyckel'];
const EVENT_LABELS = /^[a-z0-9_-]{0,32}$/;
/** Ett tak per dygn, så att ett fel i appen eller en robot inte fyller databasen. */
const EVENT_DAILY_LIMIT = 50000;

/**
 * Räknar en händelse: antal, summa och (för tider) hinkar per dygn. Ingen IP-adress,
 * inget id, ingen tidpunkt utöver dygnet sparas.
 */
/** Högst så här många anmälningar per dygn, så att en robot inte fyller tabellen. */
const WAITLIST_DAILY_LIMIT = 500;
const WAITLIST_PLANS = ['month', 'year', 'free'];

/** Rimlig e-postadress: något@något.tld, utan mellanslag, högst 254 tecken. */
export function validWaitlistEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (email.length < 6 || email.length > 254) return null;
  return /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/.test(email) ? email : null;
}

/**
 * Väntelistan för Bevakning (components/WatchOffer.tsx). Sparar e-post, valt pris och
 * språk i D1, tabellen waitlist. En adress sparas en gång; nytt val skriver över det
 * gamla. Svarar likadant oavsett om adressen redan fanns, så att listan inte kan läsas av.
 * Läs listan i Cloudflare: D1 → HISTORY → Console: SELECT * FROM waitlist ORDER BY created;
 */
async function handleWaitlist(request, env) {
  if (request.method !== 'POST') return jsonResponse({ error: 'Använd POST.' }, 405);
  const db = env && env.HISTORY;
  if (!db) return jsonResponse({ error: 'Väntelistan är inte påslagen.' }, 503);
  let body;
  try {
    const text = await request.text();
    if (text.length > 600) return jsonResponse({ error: 'För stort.' }, 400);
    body = JSON.parse(text);
  } catch {
    return jsonResponse({ error: 'Ogiltig förfrågan.' }, 400);
  }
  const email = validWaitlistEmail(body && body.email);
  const plan = WAITLIST_PLANS.includes(body && body.plan) ? body.plan : null;
  const lang = body && body.lang === 'en' ? 'en' : 'sv';
  if (!email || !plan) return jsonResponse({ error: 'Ange en giltig e-postadress.' }, 400);
  try {
    if (!(await allowCall(env, 'waitlist', WAITLIST_DAILY_LIMIT))) {
      return jsonResponse({ error: 'Försök igen i morgon.' }, 429);
    }
    await db
      .prepare('CREATE TABLE IF NOT EXISTS waitlist (email TEXT PRIMARY KEY, plan TEXT NOT NULL, lang TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL)')
      .run();
    const now = new Date().toISOString();
    await db
      .prepare('INSERT INTO waitlist (email, plan, lang, created, updated) VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT (email) DO UPDATE SET plan = ?2, lang = ?3, updated = ?4')
      .bind(email, plan, lang, now)
      .run();
  } catch {
    return jsonResponse({ error: 'Kunde inte spara just nu.' }, 503);
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

const FEEDBACK_DAILY_LIMIT = 300;
const FEEDBACK_TABS = ['trafik', 'resa', 'flyg'];

/** Synpunkten som den sparas: trimmad, 3–1000 tecken, utan styrtecken. */
export function cleanFeedback(value) {
  const text = String(value || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  return text.length >= 3 && text.length <= 1000 ? text : null;
}

/**
 * Synpunkter från knappen "Tyck till" (components/FeedbackBox.tsx). Sparar text, flik,
 * språk och tid i D1, tabellen feedback. Inga IP-adresser och inget som pekar ut avsändaren.
 * Morgonkollen läser nya rader: SELECT * FROM feedback WHERE created >= ? ORDER BY created;
 */
async function handleFeedback(request, env) {
  if (request.method !== 'POST') return jsonResponse({ error: 'Använd POST.' }, 405);
  const db = env && env.HISTORY;
  if (!db) return jsonResponse({ error: 'Synpunkter är inte påslagna.' }, 503);
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 6000) return jsonResponse({ error: 'För långt.' }, 400);
    body = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: 'Ogiltig förfrågan.' }, 400);
  }
  const text = cleanFeedback(body && body.text);
  if (!text) return jsonResponse({ error: 'Skriv minst några ord, högst 1000 tecken.' }, 400);
  const tab = FEEDBACK_TABS.includes(body && body.tab) ? body.tab : null;
  const lang = body && body.lang === 'en' ? 'en' : 'sv';
  try {
    if (!(await allowCall(env, 'feedback', FEEDBACK_DAILY_LIMIT))) {
      return jsonResponse({ error: 'Försök igen i morgon.' }, 429);
    }
    await db
      .prepare('CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT NOT NULL, text TEXT NOT NULL, tab TEXT, lang TEXT NOT NULL)')
      .run();
    await db
      .prepare('INSERT INTO feedback (created, text, tab, lang) VALUES (?1, ?2, ?3, ?4)')
      .bind(new Date().toISOString(), text, tab, lang)
      .run();
    // Integritetstexten lovar att synpunkter raderas efter 12 månader.
    await db.prepare('DELETE FROM feedback WHERE created < ?1').bind(new Date(Date.now() - 365 * 86400000).toISOString()).run();
  } catch {
    return jsonResponse({ error: 'Kunde inte spara just nu.' }, 503);
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

async function handleEvent(request, env) {
  const ok = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return jsonResponse({ error: 'Använd POST.' }, 405);
  const db = env && env.HISTORY;
  if (!db) return ok();
  let body;
  try {
    const text = await request.text();
    if (text.length > 300) return ok();
    body = JSON.parse(text);
  } catch {
    return ok();
  }
  const name = String(body?.n || '');
  const label = String(body?.l || '');
  const value = Math.max(0, Math.min(600000, Math.round(Number(body?.v) || 0)));
  if (!EVENT_NAMES.includes(name) || !EVENT_LABELS.test(label)) return ok();
  try {
    if (!(await allowCall({ HISTORY: db }, 'events', EVENT_DAILY_LIMIT))) return ok();
    const day = new Date().toISOString().slice(0, 10);
    await db
      .prepare(
        'CREATE TABLE IF NOT EXISTS events (day TEXT NOT NULL, name TEXT NOT NULL, label TEXT NOT NULL, n INTEGER NOT NULL, total INTEGER NOT NULL, under1s INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, name, label))'
      )
      .run();
    await db
      .prepare(
        'INSERT INTO events (day, name, label, n, total, under1s) VALUES (?1, ?2, ?3, 1, ?4, ?5) ' +
          'ON CONFLICT (day, name, label) DO UPDATE SET n = n + 1, total = total + ?4, under1s = under1s + ?5'
      )
      .bind(day, name, label, value, name === 'forsta_avgang' && value < 1000 ? 1 : 0)
      .run();
  } catch {
    // Mätningen får aldrig ge fel i appen.
  }
  return ok();
}

// ---- Lånecyklar nära en hållplats (action=mobility) ----

/** Stationslistan ändras sällan; antalet cyklar ofta. */
const GBFS_INFO_TTL_S = 6 * 60 * 60;
const GBFS_STATUS_TTL_S = 60;

async function gbfsJson(url, ttl, context) {
  const key = new Request(url, { method: 'GET' });
  const hit = await cacheGet(key);
  if (hit) return await hit.json();
  const res = await upstreamFetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`GBFS ${res.status}`);
  const body = await res.json();
  await cachePut(key, new Response(JSON.stringify(body), { headers: { 'Cache-Control': `max-age=${ttl}` } }), context);
  return body;
}

/**
 * GET ?action=mobility&lat=..&lon=.. → { bikes: [{ system, name, station, meters, bikes, app }] }
 * Koordinaterna är hållplatsens, inte resenärens. Ett system som inte svarar hoppas över.
 */
async function handleMobility(url, context) {
  const lat = Number(url.searchParams.get('lat') || NaN);
  const lon = Number(url.searchParams.get('lon') || NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return jsonResponse({ error: 'lat och lon krävs' }, 400);
  }
  const systems = systemsNear(lat, lon);
  const results = await Promise.all(
    systems.map(async (s) => {
      try {
        const [info, stations, status] = await Promise.all([
          gbfsJson(`${s.base}system_information.json`, GBFS_INFO_TTL_S, context),
          gbfsJson(`${s.base}station_information.json`, GBFS_INFO_TTL_S, context),
          gbfsJson(`${s.base}station_status.json`, GBFS_STATUS_TTL_S, context),
        ]);
        if (!allowedLicense(info)) return null;
        const near = nearestStation(lat, lon, stations, status);
        return near ? { system: s.id, name: s.name, app: s.app, ...near } : null;
      } catch {
        return null;
      }
    })
  );
  const bikes = results.filter(Boolean).sort((a, b) => a.meters - b.meters);
  return jsonResponse({ bikes }, 200, { 'Cache-Control': `public, max-age=${GBFS_STATUS_TTL_S}` });
}

// ---- Kuriosa om en hållplats (action=trivia) ----

/** Wikipedia ändras sällan: en vecka i Cloudflares cache, ett dygn i webbläsaren. */
const TRIVIA_CACHE_S = 7 * 24 * 60 * 60;
const TRIVIA_BROWSER_S = 24 * 60 * 60;

async function wikiPages(params) {
  return await wikiGet(wikiQueryUrl(params));
}

async function wikiGet(apiUrl) {
  const res = await upstreamFetch(apiUrl, {
    headers: { Accept: 'application/json', 'User-Agent': 'alltiditid.se (reseplanerare; https://alltiditid.se)' },
  });
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  const body = await res.json();
  return (body && body.query && body.query.pages) || [];
}

/**
 * GET ?action=trivia&name=..&lat=..&lon=..&lang=sv|en → { trivia: { kind, title, text, url, meters, lang } | null }
 * Hämtas först när någon öppnar rutan, och cachas per hållplats, så att det fungerar för
 * alla hållplatser i landet utan att bygget eller sidorna växer. Bara hållplatsens namn och
 * läge skickas till Wikipedia, inget om besökaren.
 */
export async function handleTrivia(url, context) {
  const name = (url.searchParams.get('name') || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'sv';
  let lat = Number(url.searchParams.get('lat') || NaN);
  let lon = Number(url.searchParams.get('lon') || NaN);
  if (!(lat >= 55 && lat <= 69.2 && lon >= 10.5 && lon <= 24.3)) {
    lat = NaN;
    lon = NaN;
  } else {
    lat = Math.round(lat * 1000) / 1000;
    lon = Math.round(lon * 1000) / 1000;
  }
  if (name.length < 2 && !Number.isFinite(lat)) return jsonResponse({ error: 'name eller lat och lon krävs' }, 400);

  const where = Number.isFinite(lat) ? `${lat},${lon}` : '-';
  const key = new Request(`https://cache.alltiditid.se/trivia-v3/${lang}/${encodeURIComponent(name.toLowerCase())}/${where}`);
  const hit = await cacheGet(key);
  if (hit) return hit;

  let trivia = null;
  try {
    trivia = pickTrivia(await wikiPages({ name, lat, lon, lang }), name, lang);
    if (trivia) trivia.lang = lang;
    // Engelska Wikipedia saknar ofta små svenska platser: ta den svenska texten då.
    if (!trivia && lang === 'en') {
      trivia = pickTrivia(await wikiPages({ name, lat, lon, lang: 'sv' }), name, 'sv');
      if (trivia) trivia.lang = 'sv';
    }
    if (trivia) {
      // Det roliga står sällan i ingressen: läs hela artikeln och ta den bästa meningen.
      try {
        const pages = await wikiGet(wikiArticleUrl(trivia.title, trivia.lang));
        const full = Array.isArray(pages) && pages[0] ? pages[0].extract : '';
        if (full) trivia.text = funFact(full, trivia.intro, trivia.lang);
      } catch {
        // Ingressen duger.
      }
      delete trivia.intro;
    }
  } catch {
    // Inget svar från Wikipedia: ingen ruta, och inget som cachas.
    return jsonResponse({ trivia: null }, 200, { 'Cache-Control': 'no-store' });
  }

  const fresh = jsonResponse({ trivia }, 200, { 'Cache-Control': `public, max-age=${TRIVIA_BROWSER_S}` });
  await cachePut(
    key,
    new Response(JSON.stringify({ trivia }), {
      headers: { ...JSON_HEADERS, 'Cache-Control': `public, max-age=${TRIVIA_CACHE_S}` },
    }),
    context
  );
  return fresh;
}

/**
 * "Brukar vara sen" (Vägen till 10, idé 12): de linjer från en hållplats som de senaste åtta veckorna
 * brukat gå sent vid den här timmen. Bara våra egna mätningar i D1, inget om besökaren.
 */
const PUNCTUALITY_CACHE_S = 3600;
export async function handlePunctuality(url, env, context) {
  const ids = String(url.searchParams.get('stopId') || '')
    .split(',')
    .map((x) => x.trim())
    .filter((x) => /^[\w:.-]{1,40}$/.test(x))
    .slice(0, MAX_COMBINED_STOPS);
  const hour = String(url.searchParams.get('hour') || '');
  const weekday = Number(url.searchParams.get('weekday'));
  if (!ids.length || !/^\d{2}$/.test(hour) || !(weekday >= 0 && weekday <= 6)) {
    return jsonResponse({ error: 'stopId, hour och weekday krävs' }, 400);
  }
  const db = env && env.HISTORY;
  if (!db) return jsonResponse({ lines: {} }, 200, { 'Cache-Control': 'no-store' });
  const key = new Request(`https://cache.alltiditid.se/punctuality-v1/${encodeURIComponent(ids.join(','))}/${hour}/${weekday}`);
  const hit = await cacheGet(key);
  if (hit) return hit;
  const from = new Date(Date.now() - 56 * 86400_000).toISOString().slice(0, 10);
  let lines = {};
  try {
    const marks = ids.map((_, i) => `?${i + 3}`).join(',');
    const res = await db
      .prepare(
        `SELECT line, destination, delay_min, CAST(strftime('%w', substr(scheduled_at, 1, 10)) AS INTEGER) AS weekday
         FROM departures
         WHERE stop_id IN (${marks}) AND scheduled_at >= ?1 AND substr(scheduled_at, 12, 2) = ?2
           AND status != 'cancelled' AND has_realtime = 1
         LIMIT 5000`
      )
      .bind(from, hour, ...ids)
      .all();
    lines = summarize(res.results || [], weekday);
  } catch {
    return jsonResponse({ lines: {} }, 200, { 'Cache-Control': 'no-store' });
  }
  const body = JSON.stringify({ lines });
  await cachePut(
    key,
    new Response(body, { headers: { ...JSON_HEADERS, 'Cache-Control': `public, max-age=${PUNCTUALITY_CACHE_S}` } }),
    context
  );
  return new Response(body, { headers: { ...JSON_HEADERS, 'Cache-Control': `public, max-age=${PUNCTUALITY_CACHE_S}` } });
}

/** Så länge får tavlan vänta på statistiken, och så länge sparas en stations svar. */
const TRAIN_STATS_BUDGET_MS = 1500;
const TRAIN_STATS_CACHE_S = 3 * 3600;
/**
 * Tak för hämtningarna per dygn. 48 behövs (en för avgångar och en för ankomster per timme); resten är
 * för att ta igen de första dagarna. Varje hämtning skriver några hundra rader, så taket håller
 * också insamlingen under D1:s gratisnivå på 100 000 skrivna rader per dygn, som delas med resten av appen.
 */
const TRAIN_STATS_CALLS_PER_DAY = 200;

/** Statistiken för en stations timmar, avgångar ('D') eller ankomster ('A'). Sparad i tre timmar. */
async function stationTrainStats(db, sig, dir, hours, context) {
  const cacheKey = new Request(`https://cache.alltiditid.se/tagstatistik-v1/${dir}/${encodeURIComponent(sig)}/${hours.join('-')}`);
  const hit = await cacheGet(cacheKey);
  if (hit) return await hit.json();
  const from = new Date(Date.now() - STATS_DAYS * 86400_000).toISOString().slice(0, 10);
  const res = await db
    .prepare(`SELECT hour, day, trains FROM train_hours WHERE station = ?1 AND dir = ?2 AND day >= ?3 AND hour IN (${hours.map((_, i) => `?${i + 4}`).join(',')})`)
    .bind(sig, dir, from, ...hours)
    .all();
  const stats = summarizeTrains(res.results || []);
  await cachePut(cacheKey, new Response(JSON.stringify(stats), { headers: { ...JSON_HEADERS, 'Cache-Control': `max-age=${TRAIN_STATS_CACHE_S}` } }), context);
  return stats;
}

/**
 * GET action=ankomststatistik&number=535&station=Lund C&time=17:40: hur sent just det tåget brukar vara
 * framme på stationen, för Min resa. { stats: null } när det inte finns tillräckligt med mätningar.
 */
export async function handleArrivalStats(url, env, context) {
  const numbers = String(url.searchParams.get('number') || '').split(',').filter((n) => /^\d{1,6}$/.test(n)).slice(0, 3);
  const station = String(url.searchParams.get('station') || '').trim().slice(0, 80);
  const time = String(url.searchParams.get('time') || '');
  if (!numbers.length || !station || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return jsonResponse({ error: 'number, station och time krävs' }, 400);
  const none = () => jsonResponse({ stats: null }, 200, { 'Cache-Control': 'public, max-age=600' });
  const db = env && env.HISTORY;
  const key = env && env.TRAFIKVERKET_API_KEY;
  if (!db || !key) return none();
  try {
    const sig = findLocationSignature(await fetchTrafikverketStations(key, context), station);
    if (!sig) return none();
    const stats = statsFor(await stationTrainStats(db, sig, 'A', [time.slice(0, 2)], context), numbers, `2000-01-01T${time}`);
    return stats ? jsonResponse({ stats }, 200, { 'Cache-Control': 'public, max-age=3600' }) : none();
  } catch {
    return none();
  }
}

/** Lägger statistiken på tågraderna: en fråga till D1 per station, sparad i tre timmar. */
async function addTrainStats(departures, db, key, context) {
  try {
    const byStation = new Map();
    for (const d of departures) {
      if ((d.transportMode !== 'train' && d.transportMode !== 'commuter') || !d._tvStation || !d._scheduledLocal) continue;
      if (!byStation.has(d._tvStation)) byStation.set(d._tvStation, []);
      byStation.get(d._tvStation).push(d);
    }
    if (!byStation.size) return;
    const stations = await fetchTrafikverketStations(key, context);
    await Promise.all(
      Array.from(byStation, async ([name, rows]) => {
        const sig = findLocationSignature(stations, name);
        if (!sig) return;
        const hours = Array.from(new Set(rows.map((d) => d._scheduledLocal.slice(11, 13)))).sort().slice(0, 24);
        const stats = await stationTrainStats(db, sig, 'D', hours, context);
        for (const d of rows) {
          // Pendeltågens linjenummer (40, 43) är inga tågnummer.
          const numbers = [d.trainNumber, ...(d._trainCandidates || [])].filter((n) => d.transportMode === 'train' || /^\d{3,6}$/.test(String(n || '').trim()));
          const s = statsFor(stats, numbers, d._scheduledLocal);
          if (s) d.trainStats = s;
        }
      })
    );
  } catch {
    // Tavlan utan statistik (tabellen finns inte än, eller D1 svarar inte).
  }
}

let trainStatsTablesReady = false;
/**
 * GET action=tagstatistik: hämtar nästa timme som saknas (verkliga avgångs- eller ankomsttider för alla
 * tåg i landet) från Trafikverket och sparar den i D1. Flödet Övervakning anropar den tills left är 0. Varje anrop
 * gör högst en hämtning, och samma timme hämtas bara en gång, så adressen kan vara öppen.
 */
export async function handleTrainStatsCollect(env) {
  const noStore = { 'Cache-Control': 'no-store' };
  const db = env && env.HISTORY;
  const key = env && env.TRAFIKVERKET_API_KEY;
  if (!db || !key) return jsonResponse({ error: 'D1 eller Trafikverkets nyckel saknas.' }, 503, noStore);
  if (!trainStatsTablesReady) {
    await db.batch([
      db.prepare(
        'CREATE TABLE IF NOT EXISTS train_hours (station TEXT NOT NULL, dir TEXT NOT NULL, hour TEXT NOT NULL, day TEXT NOT NULL, trains TEXT NOT NULL, PRIMARY KEY (station, dir, hour, day)) WITHOUT ROWID'
      ),
      db.prepare('CREATE TABLE IF NOT EXISTS train_hours_done (utc_hour TEXT NOT NULL, dir TEXT NOT NULL, n INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY (utc_hour, dir)) WITHOUT ROWID'),
    ]);
    trainStatsTablesReady = true;
  }
  const from = new Date(Date.now() - (BACKFILL_DAYS + 1) * 86400_000).toISOString().slice(0, 13);
  const done = (await db.prepare('SELECT utc_hour, dir FROM train_hours_done WHERE utc_hour >= ?1').bind(from).all()).results || [];
  const missing = missingHours(done.map((r) => `${r.utc_hour}|${r.dir}`));
  if (!missing.length) return jsonResponse({ left: 0 }, 200, noStore);
  if (!(await allowCall(env, 'tagstatistik', TRAIN_STATS_CALLS_PER_DAY))) return jsonResponse({ left: 0, capped: true }, 200, noStore);

  const [hour, dir] = missing[0].split('|');
  const start = Date.parse(`${hour}:00:00Z`);
  const body = `<REQUEST>
  <LOGIN authenticationkey="${key}" />
  <QUERY objecttype="TrainAnnouncement" schemaversion="1.9" limit="10000">
    <FILTER><AND>
      <EQ name="ActivityType" value="${dir === 'A' ? 'Ankomst' : 'Avgang'}" />
      <EQ name="Advertised" value="true" />
      <GTE name="AdvertisedTimeAtLocation" value="${new Date(start).toISOString()}" />
      <LT name="AdvertisedTimeAtLocation" value="${new Date(start + 3600_000).toISOString()}" />
    </AND></FILTER>
    ${['AdvertisedTrainIdent', 'LocationSignature', 'AdvertisedTimeAtLocation', 'TimeAtLocation', 'Canceled', 'Deleted'].map((f) => `<INCLUDE>${f}</INCLUDE>`).join('')}
  </QUERY>
</REQUEST>`;
  let list;
  try {
    const res = await upstreamFetch(TRAFIKVERKET_URL, { method: 'POST', headers: { 'Content-Type': 'text/xml; charset=utf-8' }, body });
    const result = res.ok ? (await res.json())?.RESPONSE?.RESULT?.[0] : null;
    if (!result || result.ERROR) throw new Error(`svar ${res.status}`);
    list = result.TrainAnnouncement || [];
  } catch (err) {
    return jsonResponse({ error: `Trafikverket: ${String((err && err.message) || err).slice(0, 80)}`, hour, dir, left: missing.length }, 502, noStore);
  }
  const rows = hourRows(list, (iso) => swedishDateTime(iso).slice(0, 16));
  const statements = [
    // En sats för alla rader: D1 tillåter 100 parametrar per sats, men en JSON-lista är en enda.
    db
      .prepare(
        "INSERT OR REPLACE INTO train_hours (station, dir, hour, day, trains) SELECT json_extract(value, '$[0]'), ?2, json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]') FROM json_each(?1)"
      )
      .bind(JSON.stringify(rows), dir),
    db.prepare('INSERT OR REPLACE INTO train_hours_done (utc_hour, dir, n, at) VALUES (?1, ?2, ?3, ?4)').bind(hour, dir, list.length, new Date().toISOString()),
  ];
  // En gång per dygn: ta bort det som är för gammalt för att räknas.
  if (hour.endsWith('T02') && dir === 'D') {
    const old = new Date(Date.now() - (STATS_DAYS + 1) * 86400_000).toISOString().slice(0, 10);
    statements.push(db.prepare('DELETE FROM train_hours WHERE day < ?1').bind(old), db.prepare('DELETE FROM train_hours_done WHERE utc_hour < ?1').bind(old));
  }
  await db.batch(statements);
  if (dir === 'D') await noteTrainNumbers(db, rows, hour);
  return jsonResponse({ hour, dir, announcements: list.length, stations: rows.length, left: missing.length - 1 }, 200, noStore);
}

/** En sida per tåg räknas om så här ofta, och så många gånger per dygn i flödet och på begäran. */
const TRAIN_PAGE_DAYS = 3;
const TRAIN_PAGES_PER_DAY = 1000;
const TRAIN_PAGES_ON_DEMAND = 300;
/** Äldre än så här räknas sidan om när någon öppnar den. */
const TRAIN_PAGE_STALE_DAYS = 10;
const TRAIN_PAGES_PER_CALL = 5;
/** Tåg som inte gått på så här länge har fått ny tidtabell: sidan tas bort. */
const TRAIN_GONE_DAYS = 14;
/** Tåg utan egen sida (pendeltåg) räknas aldrig om. */
const NEVER = '9999';

let trainPagesTableReady = false;
async function trainPagesTable(db) {
  if (trainPagesTableReady) return;
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS train_pages (number TEXT PRIMARY KEY, last_day TEXT NOT NULL, built TEXT NOT NULL DEFAULT '', ok INTEGER NOT NULL DEFAULT 0, route TEXT NOT NULL DEFAULT '', data TEXT) WITHOUT ROWID"),
    db.prepare('CREATE INDEX IF NOT EXISTS train_pages_built ON train_pages (built)'),
    db.prepare('CREATE INDEX IF NOT EXISTS train_pages_route ON train_pages (route) WHERE ok = 1'),
  ]);
  trainPagesTableReady = true;
}

/** Tågnumren som gick den hämtade timmen: listan över sidor att räkna. Får aldrig stoppa insamlingen. */
async function noteTrainNumbers(db, rows, hour) {
  try {
    await trainPagesTable(db);
    const seen = new Map();
    for (const [, , day, trains] of rows) for (const part of trains.split(';')) {
      const [ident, , value] = part.split(' ');
      if (value !== 'x' && /^[1-9]\d{0,5}$/.test(ident) && !(seen.get(ident) >= day)) seen.set(ident, day);
    }
    // En skrivning per tåg och dygn: samma dag en gång till ändrar inget.
    await db
      .prepare(
        "INSERT INTO train_pages (number, last_day) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?1) WHERE true ON CONFLICT (number) DO UPDATE SET last_day = excluded.last_day WHERE train_pages.last_day < excluded.last_day"
      )
      .bind(JSON.stringify([...seen]))
      .run();
    if (hour.endsWith('T02')) {
      const gone = new Date(Date.now() - TRAIN_GONE_DAYS * 86400_000).toISOString().slice(0, 10);
      await db.prepare('DELETE FROM train_pages WHERE last_day < ?1').bind(gone).run();
    }
  } catch (err) {
    console.warn('train_pages', String((err && err.message) || err).slice(0, 120));
  }
}

let stopSlugs = null;
/** Hållplatssidorna som finns i bygget, för länkarna från stationerna. */
async function loadStopSlugs(env, origin) {
  if (stopSlugs) return stopSlugs;
  try {
    // Sitemapen är den enda listan över hållplatssidorna som följer med bygget.
    const res = await env.ASSETS.fetch(new Request(`${origin}/sitemap.xml`));
    const list = res.ok ? [...(await res.text()).matchAll(/<loc>https:\/\/alltiditid\.se\/([a-z0-9-]+)<\/loc>/g)] : [];
    if (list.length) stopSlugs = new Set(list.map((m) => m[1]));
  } catch {
    // Utan länkar den här gången.
  }
  return stopSlugs || new Set();
}

/**
 * Räknar ett tågs sida och sparar den: resan från Trafikverket, mätningarna från D1.
 * null när tåget inte finns. Kastar när Trafikverket inte svarar.
 */
async function buildTrainPage(number, lastDay, env, context, origin) {
  const db = env.HISTORY;
  const key = env.TRAFIKVERKET_API_KEY;
  const stations = await fetchTrafikverketStations(key, context);
  const nowLocal = swedishDateTime(new Date().toISOString());
  const today = nowLocal.slice(0, 10);
  let journey = null;
  // Ett nattåg som sågs på morgonen började dagen före.
  const dayBefore = lastDay ? new Date(Date.parse(`${lastDay}T12:00:00Z`) - 86400_000).toISOString().slice(0, 10) : today;
  for (const date of new Set([lastDay || today, dayBefore, today])) {
    const found = trainJourney(await trainRun(key, number, date), stationNamer(stations), nowLocal);
    if (found.stops.length > 1) {
      journey = { ...found, number };
      break;
    }
  }
  if (!journey) {
    // Känt nummer utan resa just nu: försök igen om några dagar i stället för varje gång.
    if (lastDay) await db.prepare('UPDATE train_pages SET built = ?2 WHERE number = ?1').bind(number, new Date().toISOString()).run();
    return null;
  }
  const where = new Map((stations || []).filter((st) => Number.isFinite(st.lat)).map((st) => [st.signature, st]));
  const km = routeKm(journey.stops.map((s) => where.get(s.signature) || {}));
  const long = isLongRoute({ km, product: journey.product, operator: journey.operator });
  const own = hasOwnPage(journey.product);
  let rows = [];
  if (own) {
    const from = new Date(Date.now() - STATS_DAYS * 86400_000).toISOString().slice(0, 10);
    // CROSS JOIN: slå upp varje station på primärnyckeln, aldrig hela tabellen.
    rows =
      (
        await db
          .prepare(
            `SELECT json_extract(j.value, '$[0]') AS i, h.day AS day, substr(';' || h.trains, instr(';' || h.trains, ?3) + 1, 24) AS part
             FROM json_each(?1) j CROSS JOIN train_hours h
             ON h.station = json_extract(j.value, '$[1]') AND h.dir = json_extract(j.value, '$[2]') AND h.hour = json_extract(j.value, '$[3]') AND h.day >= ?2
             WHERE instr(';' || h.trains, ?3) > 0`
          )
          .bind(JSON.stringify(statStops(journey.stops)), from, `;${number} `)
          .all()
      ).results || [];
  }
  const record = trainRecord(journey, rows, { km, long, slugs: own ? await loadStopSlugs(env, origin) : new Set() });
  const ok = own && isIndexable(record);
  await db
    .prepare(
      'INSERT INTO train_pages (number, last_day, built, ok, route, data) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (number) DO UPDATE SET built = excluded.built, ok = excluded.ok, route = excluded.route, data = excluded.data'
    )
    .bind(number, lastDay || today, own ? new Date().toISOString() : NEVER, ok ? 1 : 0, routeSlug(record.from, record.to), JSON.stringify(record))
    .run();
  return record;
}

/** GET action=tagsidor: räknar de sidor som är äldst. Flödet Övervakning anropar den tills left är 0. */
export async function handleTrainPageBuild(env, context) {
  const noStore = { 'Cache-Control': 'no-store' };
  const db = env && env.HISTORY;
  if (!db || !env.TRAFIKVERKET_API_KEY) return jsonResponse({ error: 'D1 eller Trafikverkets nyckel saknas.' }, 503, noStore);
  await trainPagesTable(db);
  const due = new Date(Date.now() - TRAIN_PAGE_DAYS * 86400_000).toISOString();
  const list = (await db.prepare('SELECT number, last_day FROM train_pages WHERE built < ?1 ORDER BY built LIMIT ?2').bind(due, TRAIN_PAGES_PER_CALL).all()).results || [];
  let built = 0;
  for (const row of list) {
    if (!(await allowCall(env, 'tagsidor', TRAIN_PAGES_PER_DAY))) return jsonResponse({ built, left: 0, capped: true }, 200, noStore);
    try {
      await buildTrainPage(row.number, row.last_day, env, context, new URL(context.request.url).origin);
      built += 1;
    } catch (err) {
      return jsonResponse({ error: String((err && err.message) || err).slice(0, 100), built }, 502, noStore);
    }
  }
  return jsonResponse({ built, left: list.length === TRAIN_PAGES_PER_CALL ? 1 : 0 }, 200, noStore);
}

/** Sträckorna med minst tre tåg som har ett omdöme: { slug, from, to, n }. */
async function trainRoutes(db) {
  const rows = (await db.prepare('SELECT route, COUNT(*) AS n, MIN(data) AS data FROM train_pages WHERE ok = 1 GROUP BY route HAVING n >= 3').all()).results || [];
  return rows
    .filter((r) => r.route)
    .map((r) => {
      const d = JSON.parse(r.data);
      return { slug: r.route, from: d.from, to: d.to, n: r.n };
    });
}

/** Tågen på en sträcka som har ett omdöme. */
async function trainsOnRoute(db, route) {
  if (!route) return [];
  const rows = (await db.prepare('SELECT data FROM train_pages WHERE ok = 1 AND route = ?1 LIMIT 150').bind(route).all()).results || [];
  return rows.map((r) => JSON.parse(r.data));
}

/** Innehållet för adressen: det sparade, annars räknat nu. */
async function trainPageFor(path, env, context, origin) {
  const db = env.HISTORY;
  if (path.kind === 'index') return indexPage(await trainRoutes(db));
  if (path.kind === 'route') {
    const trains = await trainsOnRoute(db, path.key);
    if (!trains.length) return missingPage('route');
    return routePage(path.key, trains, (await trainsOnRoute(db, routeSlug(trains[0].to, trains[0].from))).length);
  }
  if (path.kind !== 'train') return missingPage('route');
  const row = await db.prepare('SELECT last_day, built, data FROM train_pages WHERE number = ?1').bind(path.key).first();
  let record = row && row.data ? JSON.parse(row.data) : null;
  if (!record || row.built < new Date(Date.now() - TRAIN_PAGE_STALE_DAYS * 86400_000).toISOString()) {
    // Flödet håller sidorna färska. Hit kommer bara nya tåg och nummer som någon skrivit in.
    const stale = record;
    try {
      if (await allowCall(env, 'tagsidor-besok', TRAIN_PAGES_ON_DEMAND)) record = (await buildTrainPage(path.key, row ? row.last_day : '', env, context, origin)) || stale;
      else if (!record) return missingPage('train', path.key, true);
    } catch {
      if (!record) return missingPage('train', path.key, true);
    }
  }
  if (!record) return missingPage('train', path.key);
  return trainPage(record, await trainsOnRoute(db, routeSlug(record.from, record.to)), compensationLink(record.operator, record.name));
}

/** /tag, /tag/535, /tag/stockholm-c-malmo-c och /tag/sitemap.xml (functions/tag/[[path]].js). */
export async function handleTrainPages(context) {
  const { request, env } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('', { status: 405 });
  const url = new URL(request.url);
  const asked = url.pathname.replace(/\/$/, '') === '/tag' ? String(url.searchParams.get('nr') || '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 6) : '';
  if (asked) return new Response(null, { status: 302, headers: { Location: `/tag/${asked}` } });
  const path = trainPath(url.pathname);
  // Mallen pekar på byggets stilmall. Den är med i nyckeln, annars blir sparade sidor ostylade efter en deploy.
  const shell = path.kind === 'sitemap' ? '' : await (await env.ASSETS.fetch(new Request(`${url.origin}/tag`))).text();
  const build = [...shell.matchAll(/\/([\w~-]+)\.css"/g)].map((m) => m[1]).join('.');
  const cacheKey = new Request(`https://cache.alltiditid.se/tagsida-v1/${build || 'x'}/${path.kind}/${path.key}`);
  const hit = await cacheGet(cacheKey);
  if (hit) return hit;
  let response;
  let page = null;
  try {
    if (!env.HISTORY || !env.TRAFIKVERKET_API_KEY) throw new Error('D1 eller Trafikverkets nyckel saknas');
    await trainPagesTable(env.HISTORY);
    if (path.kind === 'sitemap') {
      const numbers = ((await env.HISTORY.prepare('SELECT number FROM train_pages WHERE ok = 1 LIMIT 20000').all()).results || []).map((r) => r.number);
      response = new Response(trainSitemap(numbers, await trainRoutes(env.HISTORY)), { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=21600' } });
    } else page = await trainPageFor(path, env, context, url.origin);
  } catch (err) {
    console.warn('tagsida', String((err && err.message) || err).slice(0, 160));
    if (path.kind === 'sitemap') return new Response('', { status: 503, headers: { 'Retry-After': '3600' } });
    page = missingPage('train', path.key, true);
  }
  if (page) {
    response = new Response(fillShell(shell, page), {
      status: page.status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': page.status === 503 ? 'no-store' : 'public, max-age=300, s-maxage=3600',
        ...(page.status === 503 ? { 'Retry-After': '3600' } : {}),
      },
    });
    if (page.status === 503) return response;
  }
  await cachePut(cacheKey, response.clone(), context);
  return response;
}

/**
 * Regn inom en timme vid hållplatsen (Vägen till 10, idé 17), ur SMHI:s öppna prognos (CC BY 4.0).
 * Läget avrundas till ungefär en kilometer och cachas i tio minuter, så SMHI får få anrop.
 */
const RAIN_CACHE_S = 600;
export async function handleRain(url, context) {
  const lat = Math.round(Number(url.searchParams.get('lat')) * 100) / 100;
  const lon = Math.round(Number(url.searchParams.get('lon')) * 100) / 100;
  if (!(lat >= 55 && lat <= 69.2 && lon >= 10.5 && lon <= 24.3)) return jsonResponse({ error: 'lat och lon krävs' }, 400);
  const key = new Request(`https://cache.alltiditid.se/rain-v1/${lat},${lon}`);
  const hit = await cacheGet(key);
  if (hit) return hit;
  let rain = null;
  for (const u of smhiUrls(lat, lon)) {
    try {
      const res = await upstreamFetch(u, { headers: { Accept: 'application/json' }, cf: { cacheTtl: RAIN_CACHE_S }, signal: AbortSignal.timeout(6000) });
      if (!res.ok) continue;
      rain = rainSoon(await res.json(), Date.now());
      if (rain) break;
    } catch {
      // Prova nästa format.
    }
  }
  const body = JSON.stringify({ rain, source: 'SMHI' });
  const headers = { ...JSON_HEADERS, 'Cache-Control': rain ? `public, max-age=${RAIN_CACHE_S}` : 'no-store' };
  if (rain) await cachePut(key, new Response(body, { headers }), context);
  return new Response(body, { headers });
}


// ---- Privat statistiksida (/statistik?k=…, action=stats) ----

/**
 * SHA-256 av nyckeln i länken. Själva nyckeln står inte i koden; Nils har länken.
 * Byt nyckel: sätt STATS_KEY i Cloudflare Pages (gäller då i stället), eller byt hashen här.
 */
const STATS_KEY_SHA256 = '6f862d9eef44f20d846a353630712e0bb2d98cd50ead512724fa209c00eda652';

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function statsKeyOk(key, env) {
  const k = String(key || '');
  const expected = env && env.STATS_KEY ? await sha256Hex(env.STATS_KEY) : STATS_KEY_SHA256;
  return k.length >= 12 && (await sha256Hex(k)) === expected;
}

export async function handleStats(url, env) {
  const key = String(url.searchParams.get('k') || '');
  const expected = env && env.STATS_KEY ? await sha256Hex(env.STATS_KEY) : STATS_KEY_SHA256;
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
  if (key.length < 12 || (await sha256Hex(key)) !== expected) {
    return new Response('<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Hittades inte</title><p>Sidan finns inte.</p>', { status: 404, headers });
  }
  const db = env && env.HISTORY;
  const since = new Date(Date.now() - 12 * 7 * 86400_000).toISOString().slice(0, 10);
  let rows = [];
  let feedback = [];
  if (db) {
    try {
      const res = await db
        .prepare("SELECT day, name, label, n FROM events WHERE name IN ('anvandare', 'oppning', 'nyckel') AND day >= ?1 AND label != 'tyck_till'")
        .bind(since)
        .all();
      rows = res.results || [];
    } catch {
      // Ingen tabell än.
    }
    try {
      const res = await db.prepare('SELECT substr(created, 1, 10) AS day, COUNT(*) AS n FROM feedback WHERE created >= ?1 GROUP BY 1').bind(since).all();
      feedback = res.results || [];
    } catch {
      // Ingen tabell än.
    }
  }
  const updated = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm', dateStyle: 'short', timeStyle: 'short' });
  return new Response(statsHtml(weeklyStats(rows, feedback), updated), { status: 200, headers });
}

export async function onRequest(context) {
  const { env } = context;
  requestEnv = env || null;
  if (new URL(context.request.url).searchParams.get('action') === 'health') return await handleHealth(env);
  try {
    return await route(context);
  } finally {
    if (pendingCounts.size > 0) {
      const flush = flushUpstreamCounts(env);
      if (context.waitUntil) context.waitUntil(flush);
      else await flush;
    }
  }
}


const ROAD_EVENT_TYPES = ['Olycka', 'Hinder', 'Vägarbete', 'Restriktion', 'Viktig trafikinformation', 'Färjor'];
const ROAD_EVENT_INCLUDE = [
  'Deviation.Id',
  'Deviation.MessageType',
  'Deviation.SeverityCode',
  'Deviation.SeverityText',
  'Deviation.StartTime',
  'Deviation.EndTime',
  'Deviation.ValidUntilFurtherNotice',
  'Deviation.NumberOfLanesRestricted',
  'Deviation.RoadNumber',
  'Deviation.LocationDescriptor',
  'Deviation.Header',
  'Deviation.Geometry',
];

/** Ett Trafikverket-anrop som ger listan för objekttypen, eller null om något går fel. */
const tvBadQueries = createBadQueryMemo();

async function trafikverketList(key, objecttype, query) {
  // En fråga som Trafikverket redan avvisat (fel version eller fält) skickas inte om vid varje besök.
  if (tvBadQueries.isBad(query)) return null;
  try {
    const res = await upstreamFetch(TRAFIKVERKET_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset=utf-8' },
      body: `<REQUEST><LOGIN authenticationkey="${key}" />${query}</REQUEST>`,
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 400) tvBadQueries.mark(query);
    if (!res.ok) return null;
    const data = await res.json();
    const list = data?.RESPONSE?.RESULT?.[0]?.[objecttype];
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

/** Hämtar en lista för hela landet ur cachen, eller från Trafikverket och sparar den i två minuter. */
async function cachedRoadList(name, load, context, seconds = ROAD_CACHE_SECONDS) {
  const cacheKey = new Request(`https://cache.alltiditid.se/trafikverket/${name}`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Hämta om nedan
    }
  }
  if (await failedRecently(`lista-${name}`)) return [];
  const list = await load();
  if (!list) {
    // Felet sparas en minut, så att alla besökare inte frågar en källa som just felade.
    await markFailed(`lista-${name}`, context);
    return [];
  }
  await cachePut(
    cacheKey,
    new Response(JSON.stringify(list), { headers: { 'Cache-Control': `max-age=${seconds}` } }),
    context
  );
  return list;
}

/** Aktiva olyckor, hinder, vägarbeten och restriktioner i hela landet (Trafikverket Situation, CC0). */
async function fetchRoadEvents(key, context) {
  if (!key) return [];
  return cachedRoadList(
    'situation-v2',
    async () => {
      const types = ROAD_EVENT_TYPES.map((v) => `<EQ name="Deviation.MessageType" value="${v}" />`).join('');
      const filter = `<FILTER><AND><OR>${types}</OR><OR><GT name="Deviation.EndTime" value="$now" /><EQ name="Deviation.ValidUntilFurtherNotice" value="true" /></OR></AND></FILTER>`;
      const include = ROAD_EVENT_INCLUDE.map((f) => `<INCLUDE>${f}</INCLUDE>`).join('');
      // Med INCLUDE blir svaret litet. Godtar Trafikverket inte ett fältnamn, försök utan.
      const list =
        (await trafikverketList(key, 'Situation', `<QUERY objecttype="Situation" schemaversion="1.5" limit="5000">${filter}${include}</QUERY>`)) ||
        (await trafikverketList(key, 'Situation', `<QUERY objecttype="Situation" schemaversion="1.5" limit="5000">${filter}</QUERY>`));
      return list ? parseSituations(list, Date.now()).map((ev) => (ev.line ? { ...ev, line: thinLine(ev.line, 40) } : ev)) : null;
    },
    context
  );
}

const TRAFFIC_FLOW_INCLUDE = ['SiteId', 'MeasurementTime', 'VehicleType', 'VehicleFlowRate', 'AverageVehicleSpeed', 'MeasurementSide', 'Geometry.WGS84'];

/**
 * Uppmätt fart vid Trafikverkets detektorer i hela landet (TrafficFlow, CC0).
 * Ersätter TravelTimeRoute, som slutar uppdateras 2027-02-01.
 */
async function fetchTrafficFlow(key, context) {
  if (!key) return [];
  return cachedRoadList(
    'trafficflow-v1',
    async () => {
      const filter = '<FILTER><GT name="MeasurementTime" value="$dateadd(-0.00:15:00)" /></FILTER>';
      const include = TRAFFIC_FLOW_INCLUDE.map((f) => `<INCLUDE>${f}</INCLUDE>`).join('');
      // Godtar Trafikverket inte filtret eller ett fältnamn, försök enklare.
      const list =
        (await trafikverketList(key, 'TrafficFlow', `<QUERY objecttype="TrafficFlow" schemaversion="1.4" limit="20000">${filter}${include}</QUERY>`)) ||
        (await trafikverketList(key, 'TrafficFlow', '<QUERY objecttype="TrafficFlow" schemaversion="1.4" limit="20000" />'));
      return list ? parseTrafficFlow(list, Date.now()) : null;
    },
    context
  );
}

/** Vägfärjornas leder som linjer, cachade ett dygn. */
async function fetchFerryRouteLines(key, context) {
  if (!key) return [];
  return cachedRoadList(
    'ferry-lines-v1',
    async () => {
      const list = await trafikverketList(key, 'FerryRoute', '<QUERY objecttype="FerryRoute" schemaversion="1.2" limit="200" />');
      return list ? ferryRouteLines(list).map((r) => ({ ...r, line: thinLine(r.line, 60) })) : null;
    },
    context,
    STATION_LIST_CACHE_SECONDS
  );
}

/** Trafikverkets vägkameror i hela landet, cachade tio minuter. */
async function fetchCameras(key, context) {
  if (!key) return [];
  return cachedRoadList(
    'cameras-v1',
    async () => {
      const list = await trafikverketList(key, 'Camera', '<QUERY objecttype="Camera" schemaversion="1" limit="10000"><FILTER><EQ name="Active" value="true" /></FILTER></QUERY>');
      return list ? parseCameras(list) : null;
    },
    context,
    600
  );
}

/** Vägväderstationerna i hela landet, cachade tio minuter. Nya objekttypen först, sedan den äldre. */
async function fetchRoadWeather(key, context) {
  if (!key) return [];
  return cachedRoadList(
    'roadweather-v1',
    async () => {
      const now = await trafikverketList(key, 'WeatherMeasurepoint', '<QUERY objecttype="WeatherMeasurepoint" schemaversion="2.1" limit="5000" />');
      const parsed = now ? parseWeather(now) : [];
      if (parsed.length) return parsed;
      const old = await trafikverketList(key, 'WeatherStation', '<QUERY objecttype="WeatherStation" schemaversion="1" limit="5000" />');
      return old ? parseWeather(old) : null;
    },
    context,
    600
  );
}

/** Besvärligt väglag (kod 2–4) i hela landet, Trafikverket RoadCondition, cachat fem minuter. */
async function fetchRoadConditions(key, context) {
  if (!key) return [];
  return cachedRoadList(
    'roadcondition-v1',
    async () => {
      const filter = '<FILTER><AND><GT name="ConditionCode" value="1" /><EQ name="Deleted" value="false" /></AND></FILTER>';
      const list =
        (await trafikverketList(key, 'RoadCondition', `<QUERY objecttype="RoadCondition" schemaversion="1.2" limit="10000">${filter}</QUERY>`)) ||
        (await trafikverketList(key, 'RoadCondition', `<QUERY objecttype="RoadCondition" schemaversion="1.1" limit="10000">${filter}</QUERY>`));
      return list ? parseRoadConditions(list, Date.now()) : null;
    },
    context,
    300
  );
}

/**
 * Störningar på järnvägen i hela landet, cachade två minuter. Trafikverket har ersatt
 * TrainMessage med OperativeEvent (namespace ols.open); TrainMessage svarar 400 sedan nov 2026.
 */
const OPERATIVE_EVENT_INCLUDE = [
  'Deleted',
  'TrafficImpact.PublicMessage.Header',
  'TrafficImpact.PublicMessage.Description',
  'TrafficImpact.PublicMessage.StartDateTime',
  'TrafficImpact.PublicMessage.EndDateTime',
  'TrafficImpact.SelectedSection.SectionLocation.Signature',
  'TrafficImpact.SelectedSection.SectionLocation.Affected',
];

async function fetchTrainMessages(key, context, status = {}) {
  if (!key) return [];
  return cachedRoadList(
    'trainmessage-v3',
    async () => {
      const filter =
        '<FILTER><EQ name="Deleted" value="false" /><GTE name="TrafficImpact.PublicMessage.EndDateTime" value="$now" /><EXISTS name="TrafficImpact.PublicMessage.Description" value="true" /></FILTER>';
      const include = OPERATIVE_EVENT_INCLUDE.map((f) => `<INCLUDE>${f}</INCLUDE>`).join('');
      const head = '<QUERY objecttype="OperativeEvent" namespace="ols.open" schemaversion="1" limit="2000">';
      // Med INCLUDE blir svaret litet. Godtas inte ett fältnamn, försök utan.
      const list =
        (await trafikverketList(key, 'OperativeEvent', `${head}${filter}${include}</QUERY>`)) ||
        (await trafikverketList(key, 'OperativeEvent', `${head}${filter}</QUERY>`));
      if (!list) status.failed = true;
      // En veckas planerade störningar också (sidan Störningar); tavlan filtrerar på start.
      return list ? parseOperativeEvents(list, Date.now(), PLANNED_DAYS * 86_400_000) : null;
    },
    context
  );
}

/** Krisinformations råd om resor (lib/crisis.mjs), cachade tio minuter. Fel ger en tom lista. */
async function fetchCrisis(context, status = {}) {
  const key = new Request('https://cache.alltiditid.se/krisinformation-v1');
  const hit = await cacheGet(key);
  if (hit) {
    try {
      return await hit.json();
    } catch {
      // Hämta igen.
    }
  }
  if (await failedRecently('krisinformation')) {
    status.failed = true;
    return [];
  }
  try {
    const res = await upstreamFetch(KRIS_URL, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (!Array.isArray(data)) throw new Error('format');
    const items = crisisItems(data);
    await cachePut(key, new Response(JSON.stringify(items), { headers: { 'Cache-Control': 'max-age=600' } }), context);
    return items;
  } catch {
    status.failed = true;
    await markFailed('krisinformation', context, 300);
    return [];
  }
}

/** Stationsskärmarnas meddelanden i hela landet (lib/stationMessages.mjs), cachade fem minuter. */
async function fetchStationMessages(key, context) {
  if (!key) return [];
  return cachedRoadList(
    'stationsmeddelanden-v1',
    async () => {
      const head = '<QUERY objecttype="TrainStationMessage" schemaversion="1" limit="3000">';
      const filter = '<FILTER><EQ name="Deleted" value="false" /></FILTER>';
      const include = STATION_MESSAGE_INCLUDE.map((f) => `<INCLUDE>${f}</INCLUDE>`).join('');
      const list =
        (await trafikverketList(key, 'TrainStationMessage', `${head}${filter}${include}</QUERY>`)) ||
        (await trafikverketList(key, 'TrainStationMessage', `${head}${filter}</QUERY>`));
      return list ? parseStationMessages(list) : null;
    },
    context,
    300
  );
}

/**
 * GET action=ferryroad&harbor=<id>: kamerabild, vägväder och störningar vid ett färjeläge.
 * Allt kommer ur listor för hela landet, så antalet anrop beror inte på antalet användare.
 */
/** Kamerabild och vägväder vid färjeläget som är äldre än så här visas inte. */
const FERRY_ROAD_MAX_AGE_MS = 3 * 3600_000;

async function handleFerryRoad(url, env, context) {
  const harbor = String(url.searchParams.get('harbor') || '').replace(/^fv:/, '');
  if (!/^\d{1,9}$/.test(harbor)) return jsonResponse({ error: 'Okänt färjeläge.' }, 400);
  const key = env && env.TRAFIKVERKET_API_KEY;
  if (!key) return jsonResponse({ camera: null, weather: null, events: [] }, 200, { 'Cache-Control': 'public, max-age=300' });
  const route = routeForHarbor(await fetchFerryRouteLines(key, context), harbor);
  if (!route) return jsonResponse({ camera: null, weather: null, events: [] }, 200, { 'Cache-Control': 'public, max-age=300' });
  const [cameras, weather, events] = await Promise.all([fetchCameras(key, context), fetchRoadWeather(key, context), fetchRoadEvents(key, context)]);
  // Gamla bilder och mätningar (en kamera som stått still i en vecka) visas inte som aktuella
  // (buggpanelen 28 dec 2026). Utan tid räknas de som färska.
  const fresh = (x) => {
    const t = Date.parse(x && x.at);
    return !Number.isFinite(t) || Date.now() - t <= FERRY_ROAD_MAX_AGE_MS;
  };
  const camera = nearestTo(route.line, (cameras || []).filter(fresh), CAMERA_MAX_M);
  const station = nearestTo(route.line, (weather || []).filter(fresh), WEATHER_MAX_M);
  return jsonResponse(
    {
      route: route.name,
      camera: camera ? { name: camera.name, url: camera.url, at: Number.isFinite(Date.parse(camera.at)) ? stockholmClock(Date.parse(camera.at)) : null } : null,
      weather: station
        ? { name: station.name, air: station.air, road: station.road, wind: station.wind, at: station.at && Number.isFinite(Date.parse(station.at)) ? stockholmClock(Date.parse(station.at)) : null }
        : null,
      events: eventsAlong(route.line, events, FERRY_EVENT_M),
      checkedAt: stockholmClock(Date.now()),
    },
    200,
    { 'Cache-Control': 'public, max-age=120' }
  );
}

/** SMHI:s vädervarningar som gäller snart, cachade tio minuter (en hämtning för hela landet). */
async function fetchWeatherWarnings(context, status = {}) {
  return cachedRoadList(
    'smhi-warnings-v2',
    async () => {
      try {
        const res = await upstreamFetch(SMHI_WARNINGS, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) {
          status.failed = true;
          return null;
        }
        return activeWarnings(await res.json(), Date.now());
      } catch {
        status.failed = true;
        return null;
      }
    },
    context,
    600
  );
}

/** Pendlarparkeringar och laddplatser nära en station: OpenStreetMap, och NOBIL när nyckeln finns. Cachat sex timmar. */
const PARKING_CALLS_PER_DAY = 1500;
async function parkingNear(to, env, context) {
  const lat = Math.round(to.lat * 1000) / 1000;
  const lon = Math.round(to.lon * 1000) / 1000;
  const cacheKey = new Request(`https://cache.alltiditid.se/parkering-v1/${lat},${lon}`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Hämta om nedan
    }
  }
  let result = { parking: [], chargers: [] };
  if (await allowCall(env, 'overpass', PARKING_CALLS_PER_DAY)) {
    try {
      const res = await upstreamFetch(OVERPASS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'alltiditid.se (parkering vid stationen)' },
        body: `data=${encodeURIComponent(overpassQuery(lat, lon))}`,
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) result = parseOverpass(await res.json(), to.lat, to.lon);
    } catch {
      // Utan parkeringar
    }
  }
  const nobilKey = env && env.NOBIL_KEY;
  if (nobilKey && (await allowCall(env, 'nobil', PARKING_CALLS_PER_DAY))) {
    try {
      const q = `apikey=${encodeURIComponent(nobilKey)}&apiversion=3&action=search&type=near&lat=${lat}&long=${lon}&distance=${PARK_RADIUS_M}&limit=10&format=json`;
      const res = await upstreamFetch(`${NOBIL_SEARCH}?${q}`, { signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const chargers = parseNobil(await res.json(), to.lat, to.lon);
        if (chargers.length) result = { ...result, chargers, chargersFrom: 'nobil' };
      }
    } catch {
      // OpenStreetMap räcker
    }
  }
  await cachePut(cacheKey, new Response(JSON.stringify(result), { headers: { 'Cache-Control': 'max-age=21600' } }), context);
  return result;
}

/** Vägen från Geoapify (minuter, km och en glesad linje), cachad tio minuter per avrundad sträcka. */
async function driveRoute(from, to, env, context) {
  const cacheKey = new Request(`https://cache.alltiditid.se/drive-v2/${from.lat},${from.lon}/${to.lat},${to.lon}`);
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Räkna om nedan
    }
  }
  // Geoapify om nyckeln finns, annars (eller om den inte svarar) FOSSGIS öppna OSRM-server för
  // OpenStreetMap. Båda är gratis; OSRM-servern är till för måttlig användning, därav taket.
  const key = env && env.GEOAPIFY_KEY;
  let route = null;
  if (key && (await allowCall(env, 'geoapify-route', DRIVE_CALLS_PER_DAY))) {
    try {
      const res = await upstreamFetch(
        `https://api.geoapify.com/v1/routing?waypoints=${from.lat},${from.lon}|${to.lat},${to.lon}&mode=drive&apiKey=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (res.ok) {
        const data = await res.json();
        const parsed = parseRoute(data);
        if (parsed) route = { ...parsed, line: thinLine(routeLine(data?.features?.[0]?.geometry), 400) };
      }
    } catch {
      route = null;
    }
  }
  if (!route && (await allowCall(env, 'osrm-route', OSRM_CALLS_PER_DAY))) {
    try {
      const res = await upstreamFetch(
        `https://routing.openstreetmap.de/routed-car/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=simplified&geometries=geojson`,
        { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'alltiditid.se (Hämta, körtid)' } }
      );
      if (res.ok) {
        const data = await res.json();
        const parsed = parseOsrmRoute(data);
        if (parsed) route = { ...parsed, line: thinLine(routeLine(data?.routes?.[0]?.geometry), 400) };
      }
    } catch {
      route = null;
    }
  }
  if (!route) return { error: 'Kunde inte räkna körtiden just nu.', status: 502 };
  await cachePut(
    cacheKey,
    new Response(JSON.stringify(route), { headers: { 'Cache-Control': `max-age=${DRIVE_CACHE_SECONDS}` } }),
    context
  );
  return route;
}

/**
 * POST action=drive med { from: { lat, lon }, to: { lat, lon } }: körtid, kö och händelser på vägen, för Hämta.
 * Positionen skickas i innehållet, avrundas till cirka 100 m och sparas inte. Svaret cachas
 * tio minuter per avrundad sträcka, så att sidan kan fråga om utan att krediterna tar slut.
 */
async function handleDrive(request, env, context) {
  if (request.method !== 'POST') return jsonResponse({ error: 'Använd POST med { from, to }.' }, 405, { Allow: 'POST' });
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const from = roundPoint(body && body.from, 3);
  const to = roundPoint(body && body.to, 4);
  if (!from || !to || !inSweden(from.lat, from.lon) || !inSweden(to.lat, to.lon)) {
    return jsonResponse({ error: 'Ange två platser i Sverige.' }, 400);
  }
  if (crowKm(from, to) > MAX_DRIVE_KM) return jsonResponse({ error: 'För långt för att räkna körtid.' }, 400);
  const route = await driveRoute(from, to, env, context);
  if (route.error) return jsonResponse({ error: route.error }, route.status || 502);
  // Trafikverket får aldrig stoppa körtiden: saknas nyckel eller svar blir det "utan trafik".
  const tvKey = env && env.TRAFIKVERKET_API_KEY;
  const line = Array.isArray(route.line) ? route.line : [];
  let events = [];
  let delay = null;
  let checkedAt = null;
  let condition = null;
  if (tvKey && line.length > 1) {
    const [roadEvents, flowSites, conditions] = await Promise.all([
      fetchRoadEvents(tvKey, context),
      fetchTrafficFlow(tvKey, context),
      fetchRoadConditions(tvKey, context),
    ]);
    events = eventsAlong(line, roadEvents);
    delay = flowDelayAlong(line, flowSites);
    condition = conditionAlong(line, conditions);
    checkedAt = stockholmClock(Date.now());
  }
  let near = { parking: [], chargers: [] };
  try {
    near = await parkingNear(to, env, context);
  } catch {
    // Körtiden utan parkering
  }
  return jsonResponse(
    {
      minutes: route.minutes,
      km: route.km,
      traffic: delay !== null,
      delayMin: delay ? delay.minutes : null,
      events,
      ...(condition ? { roadCondition: condition } : {}),
      ...(near.parking.length ? { parking: near.parking } : {}),
      ...(near.chargers.length ? { chargers: near.chargers, ...(near.chargersFrom ? { chargersFrom: near.chargersFrom } : {}) } : {}),
      checkedAt,
    },
    200,
    { 'Cache-Control': 'private, max-age=60' }
  );
}

// ---------------------------------------------------------------------------
// Norge (Entur) och Finland (Digitraffic för VR:s tåg, Digitransit för lokaltrafiken).
// Allt i svensk tid, som resten av sidan. Inget av det får stoppa de svenska tavlorna.
// ---------------------------------------------------------------------------

const NORDIC_CACHE_SECONDS = 30;
const NORDIC_STALE_SECONDS = 6 * 60 * 60;
const NORDIC_SEARCH_TIMEOUT_MS = 2500;
/** Digitransit är gratis men har kvoter: högst så här många anrop per dygn från oss. */
const DIGITRANSIT_CALLS_PER_DAY = 5000;
/** OpenBoards gratisnivå: högst 10 anrop i sekunden. En tavla är ett anrop och cachas, så vi håller oss långt under. */
const DB_CALLS_PER_DAY = 8000;

function isNordicStop(stopId) {
  const id = String(stopId || '');
  return id.startsWith(ENTUR_PREFIX) || id.startsWith(FI_TRAIN_PREFIX) || id.startsWith(FI_LOCAL_PREFIX) || id.startsWith(DE_PREFIX);
}

async function enturPost(url, body) {
  const res = await upstreamFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'ET-Client-Name': ENTUR_CLIENT },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(String(res.status));
  const data = await res.json();
  // GraphQL-fel kommer som 200: utan data är det ett fel, så att sparad tavla används
  // i stället för en tom (backendpanelen runda 2).
  if (data && Array.isArray(data.errors) && data.errors.length && !data.data?.stopPlace && !data.data?.stop && !data.data?.station) {
    throw new Error(`GraphQL: ${String(data.errors[0]?.message || 'fel').slice(0, 60)}`);
  }
  return data;
}

/** VR:s stationer med persontrafik, cachade ett dygn. */
async function fetchRailStations(context) {
  const cacheKey = new Request('https://cache.alltiditid.se/digitraffic/rail-stations-v1');
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Hämta om nedan
    }
  }
  try {
    const res = await upstreamFetch(`${DIGITRAFFIC_RAIL}/metadata/stations`, { headers: DIGITRAFFIC_HEADERS, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const stations = parseRailStations(await res.json());
    if (stations.length) {
      await cachePut(
        cacheKey,
        new Response(JSON.stringify(stations), { headers: { 'Cache-Control': `max-age=${STATION_LIST_CACHE_SECONDS}` } }),
        context
      );
    }
    return stations;
  } catch {
    return [];
  }
}

/** Digitraffics orsakskoder (finska namn), en gång per dygn. Fel → inga orsaker, tavlan visas ändå. */
async function fetchCauseNames(context) {
  const cacheKey = new Request('https://cache.alltiditid.se/digitraffic/cause-codes-v1');
  const cached = await cacheGet(cacheKey);
  if (cached) {
    try {
      return await cached.json();
    } catch {
      // Hämta om nedan
    }
  }
  if (await failedRecently('digitraffic-causes')) return {};
  try {
    const res = await upstreamFetch(`${DIGITRAFFIC_RAIL}/metadata/cause-category-codes`, { headers: DIGITRAFFIC_HEADERS, signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(String(res.status));
    const names = causeNameMap(await res.json());
    if (Object.keys(names).length) {
      await cachePut(cacheKey, new Response(JSON.stringify(names), { headers: { 'Cache-Control': 'max-age=86400' } }), context);
    }
    return names;
  } catch {
    await markFailed('digitraffic-causes', context, 600);
    return {};
  }
}

/** Sökträffar i Norge och Finland. Svarar källan inte inom några sekunder blir det inga. */
async function nordicHits(q, context) {
  const query = String(q || '').trim();
  if (query.length < 3) return [];
  const env = context && context.env;
  const timeout = () => AbortSignal.timeout(NORDIC_SEARCH_TIMEOUT_MS);
  const norway = (async () => {
    const res = await upstreamFetch(
      `${ENTUR_GEOCODER}?q=${encodeURIComponent(query)}&layers=stopPlace&limit=6&lang=no`,
      { headers: { 'ET-Client-Name': ENTUR_CLIENT }, signal: timeout() }
    );
    return res.ok ? enturHits(await res.json(), query, 2) : [];
  })().catch(() => []);
  const rail = fetchRailStations(context).then((st) => searchRailStations(st, query, 2)).catch(() => []);
  const local = (async () => {
    const key = env && env.DIGITRANSIT_KEY;
    if (!key || !(await allowCall(env, 'digitransit', DIGITRANSIT_CALLS_PER_DAY))) return [];
    const res = await upstreamFetch(
      `${DIGITRANSIT_GEOCODING}?text=${encodeURIComponent(query)}&layers=station,stop&size=6&lang=sv`,
      { headers: { 'digitransit-subscription-key': key }, signal: timeout() }
    );
    return res.ok ? digitransitHits(await res.json(), query, 2) : [];
  })().catch(() => []);
  const germany = (async () => {
    const id = env && (env.DB_CLIENT_ID || env.DB_CLIENT_KEY);
    const key = env && env.DB_API_KEY;
    if (!id || !key || query.length < 4) return [];
    // Stora stationer finns i en inbyggd lista; övriga söks i StaDa om appen prenumererar på den.
    const known = knownStationHits(query, 2);
    if (known.length || !(await allowCall(env, 'db-stada', DB_CALLS_PER_DAY))) return known;
    const res = await upstreamFetch(`${DB_STADA}?searchstring=${encodeURIComponent(`${query}*`)}&limit=10`, {
      headers: { 'DB-Client-ID': id, 'DB-Api-Key': key, Accept: 'application/json' },
      signal: timeout(),
    });
    return res.ok ? stadaHits(await res.json(), query, 2) : [];
  })().catch(() => []);
  // Danmark: Rejseplanens tidtabeller som statiska filer (public/danmark/sok), inga anrop utåt.
  const denmark = (async () => {
    const key = danishQueryKey(query);
    if (!key) return [];
    const list = await danishAsset(`sok/${key}.json`, env);
    return list ? danishHits(list, query, 3) : [];
  })().catch(() => []);
  return (await Promise.all([norway, rail, local, germany, denmark])).flat();
}

// ---------------------------------------------------------------------------
// Danmark (Rejseplanens GTFS, CC BY 4.0). Filerna byggs av scripts/build-denmark.mjs när sajten
// byggs och läses via ASSETS, så de kostar inga anrop. Bara tidtabell, ingen realtid.
// ---------------------------------------------------------------------------

const danishCache = new Map();

/** En fil under public/danmark/, sparad i minnet en stund. null om den saknas. */
async function danishAsset(path, env) {
  const hit = danishCache.get(path);
  if (hit && hit.until > Date.now()) return hit.data;
  if (!(env && env.ASSETS && typeof env.ASSETS.fetch === 'function')) return null;
  let data = null;
  try {
    const res = await env.ASSETS.fetch(new Request(`https://assets.local/danmark/${path}`));
    // Pages svarar med startsidan (200, HTML) för filer som saknas, så bara JSON räknas.
    if (res.ok && String(res.headers.get('content-type') || '').includes('json')) data = await res.json();
  } catch {
    data = null;
  }
  if (danishCache.size > 60) danishCache.clear();
  danishCache.set(path, { data, until: Date.now() + (data ? 30 * 60000 : 60000) });
  return data;
}

/** GET action=board för en dansk plats (id "dk:<stop_id>"). */
async function handleDanishBoard(url, env) {
  const stopId = String(url.searchParams.get('stopId') || '');
  const id = danishStopId(stopId);
  if (!id) return jsonResponse({ error: 'Okänd hållplats.' }, 400);
  const direction = url.searchParams.get('direction') === 'arrivals' ? 'arrivals' : 'departures';
  const mode = url.searchParams.get('mode') || 'all';
  const shard = await danishAsset(`t/${danishShardOf(id)}.json`, env);
  if (!shard || !shard.p || !shard.p[id]) {
    return jsonResponse({ error: 'Danmarks tidtabeller saknas just nu. Försök igen senare.' }, 503, { 'Cache-Control': 'public, max-age=60' });
  }
  const nowLocal = swedishDateTime(new Date().toISOString());
  const board = danishBoard(shard, id, direction, nowLocal);
  if (board.outOfRange && !board.departures.length) {
    return jsonResponse({ error: 'Danmarks tidtabell har gått ut och uppdateras vid nästa bygge.' }, 503, { 'Cache-Control': 'public, max-age=60' });
  }
  const departures = mode === 'all' ? board.departures : board.departures.filter((d) => d.transportMode === mode);
  return jsonResponse(
    { departures, source: 'rejseplanen', timetableOnly: true, updatedAt: new Date().toISOString() },
    200,
    { 'Cache-Control': 'public, max-age=30' }
  );
}

/** GET action=board för en norsk eller finsk hållplats. */
async function handleNordicBoard(url, env, context) {
  const stopId = String(url.searchParams.get('stopId') || '');
  const direction = url.searchParams.get('direction') === 'arrivals' ? 'arrivals' : 'departures';
  const mode = url.searchParams.get('mode') || 'all';
  const freshKey = cacheKeyFor('norden', encodeURIComponent(stopId), direction);
  const staleKey = cacheKeyFor('norden-sparad', encodeURIComponent(stopId), direction);
  const fresh = await cacheGet(freshKey);
  let body = null;
  if (fresh) {
    try {
      body = await fresh.json();
    } catch {
      body = null;
    }
  }
  if (!body) {
    const nowLocal = swedishDateTime(new Date().toISOString());
    try {
      if (stopId.startsWith(ENTUR_PREFIX)) {
        const id = enturStopId(stopId);
        if (!id) return jsonResponse({ error: 'Okänd hållplats.' }, 400);
        // Nya fält (trängsel, osäker prognos, råd) först; godtas de inte, den gamla frågan.
        const data = await enturPost(ENTUR_JP, enturBoardQuery(id, direction)).catch(() => enturPost(ENTUR_JP, enturBoardQuery(id, direction, 40, false)));
        body = { departures: enturBoard(data, direction, nowLocal, swedishDateTime), source: 'entur' };
      } else if (stopId.startsWith(FI_TRAIN_PREFIX)) {
        const code = railCode(stopId);
        if (!code) return jsonResponse({ error: 'Okänd station.' }, 400);
        const counts =
          direction === 'arrivals'
            ? 'arrived_trains=0&arriving_trains=30&departed_trains=0&departing_trains=0'
            : 'arrived_trains=0&arriving_trains=0&departed_trains=0&departing_trains=30';
        const [res, stations] = await Promise.all([
          upstreamFetch(`${DIGITRAFFIC_RAIL}/live-trains/station/${encodeURIComponent(code)}?${counts}&include_nonstopping=false`, {
            headers: DIGITRAFFIC_HEADERS,
            signal: AbortSignal.timeout(8000),
          }),
          fetchRailStations(context),
        ]);
        if (!res.ok) throw new Error(String(res.status));
        const byCode = Object.fromEntries(stations.map((st) => [st.code, st]));
        const trains = await res.json();
        // Orsaksnamnen behövs bara när något tåg är sent eller inställt.
        const anyLate = Array.isArray(trains) && trains.some((t) => t && (t.cancelled || (t.timeTableRows || []).some((r) => r.differenceInMinutes > 0)));
        const causeNames = anyLate ? await fetchCauseNames(context) : {};
        body = { departures: vrBoard(trains, code, direction, nowLocal, swedishDateTime, byCode, causeNames), source: 'digitraffic' };
      } else if (stopId.startsWith(DE_PREFIX)) {
        const eva = evaOf(stopId);
        if (!eva) return jsonResponse({ error: 'Okänd station.' }, 400);
        const id = env && (env.DB_CLIENT_ID || env.DB_CLIENT_KEY);
        const key = env && env.DB_API_KEY;
        if (!id || !key) return jsonResponse({ error: 'Tågen i Tyskland är inte påslagna än.' }, 503);
        if (!(await allowCall(env, 'db-openboards', DB_CALLS_PER_DAY))) return staleOr(staleKey, { error: 'Tiderna uppdateras igen senare.' }, 503);
        const res = await upstreamFetch(`${DB_OPENBOARDS}/${direction === 'arrivals' ? 'arrivals' : 'departures'}`, {
          method: 'POST',
          headers: { 'DB-Client-ID': id, 'DB-Api-Key': key, Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify(openBoardsRequest(eva)),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error(`db ${res.status}`);
        body = { departures: dbBoard(await res.json(), direction, nowLocal, swedishDateTime), source: 'db' };
      } else {
        const stop = localStop(stopId);
        if (!stop) return jsonResponse({ error: 'Okänd hållplats.' }, 400);
        const key = env && env.DIGITRANSIT_KEY;
        if (!key) return jsonResponse({ error: 'Lokaltrafiken i Finland är inte påslagen än.' }, 503);
        if (!(await allowCall(env, 'digitransit', DIGITRANSIT_CALLS_PER_DAY))) {
          return staleOr(staleKey, { error: 'Tiderna uppdateras igen senare.' }, 503);
        }
        const res = await upstreamFetch(DIGITRANSIT_ROUTING, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'digitransit-subscription-key': key },
          body: JSON.stringify(digitransitQuery(stop, direction)),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error(String(res.status));
        body = { departures: digitransitBoard(await res.json(), stop, direction, nowLocal, swedishDateTime), source: 'digitransit' };
      }
    } catch {
      return staleOr(staleKey, { error: 'Kunde inte hämta tiderna just nu.' }, 502);
    }
    body.updatedAt = new Date().toISOString();
    await cachePut(freshKey, jsonResponse(body, 200, { 'Cache-Control': `public, max-age=${NORDIC_CACHE_SECONDS}` }), context);
    await cachePut(staleKey, jsonResponse(body, 200, { 'Cache-Control': `public, max-age=${NORDIC_STALE_SECONDS}` }), context);
  }
  const departures = mode === 'all' ? body.departures : body.departures.filter((d) => d.transportMode === mode);
  return jsonResponse({ ...body, departures }, 200, { 'Cache-Control': `public, max-age=${NORDIC_CACHE_SECONDS}` });
}

const SL_DEVIATIONS_URL = 'https://deviations.integration.sl.se/v1/messages?future=true';
const VT_SITUATIONS_URL = 'https://ext-api.vasttrafik.se/ts/v1/traffic-situations';

/** SL:s störningar och planerade avvikelser, hela länet, cachade två minuter (ingen nyckel; SL ber om högst ett anrop i minuten). */
async function fetchSlDeviations(context, status = {}) {
  return cachedRoadList(
    'sl-deviations-v1',
    async () => {
      try {
        const res = await upstreamFetch(SL_DEVIATIONS_URL, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) throw new Error(`SL deviations ${res.status}`);
        return parseSlDeviations(await res.json(), Date.now());
      } catch {
        status.failed = true;
        return null;
      }
    },
    context,
    120
  );
}

/** Västtrafiks trafikstörningar (Traffic Situations v1), cachade två minuter. Samma nyckel som tavlan. */
async function fetchVtSituations(env, context, status = {}) {
  if (!env.VASTTRAFIK_KEY || !env.VASTTRAFIK_SECRET) {
    status.missing = true;
    return [];
  }
  return cachedRoadList(
    'vt-situations-v1',
    async () => {
      try {
        let token = await getVasttrafikToken(env.VASTTRAFIK_KEY, env.VASTTRAFIK_SECRET, context);
        let res = await upstreamFetch(VT_SITUATIONS_URL, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
        if (res.status === 401 || res.status === 403) {
          token = await getVasttrafikToken(env.VASTTRAFIK_KEY, env.VASTTRAFIK_SECRET, context, true);
          res = await upstreamFetch(VT_SITUATIONS_URL, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
        }
        if (!res.ok) throw new Error(`Västtrafik ts ${res.status}`);
        const data = await res.json();
        return parseVtSituations(Array.isArray(data) ? data : data?.results || data?.trafficSituations || [], Date.now());
      } catch {
        status.failed = true;
        return null;
      }
    },
    context,
    120
  );
}

/**
 * GET action=disruptions: sidan Störningar. Allt kommer ur listor för hela landet
 * (cachade 2–10 min), så antalet anrop beror inte på antalet besökare. Varje källa
 * får fela för sig; sidan säger då vilken som inte svarar i stället för att vara tom.
 */
/**
 * Regionala störningar (GTFS Sweden 3 ServiceAlerts) per operatör, cachade 20 min. Samma
 * nyckel och månadskvot som fordonspositionerna, så egen dygnsgräns. När gränsen är nådd
 * eller flödet inte svarar används den senaste listan (högst 12 h gammal).
 */
// 5 min (flödet uppdateras var 15 s): 14 operatörer × 288 = 4 032 anrop per dygn, inom
// dygnsgränsen 5 000 och Silver (2 000 000/mån). Var 20 min före backendpanelen, 2 h på Bronze.
const ALERTS_TTL = 5 * 60;
const ALERTS_STALE_TTL = 12 * 3600;
const GTFS_ALERTS_DAILY_LIMIT = 5000;

/** Listan för en operatör. mayFetch false: bara det som redan finns i cachen. */
async function operatorAlerts(key, operator, context, mayFetch = true, status = {}) {
  const meta = ALERT_OPERATORS.find((o) => o[0] === operator);
  if (!meta || !key) return [];
  const fresh = new Request(`https://cache.alltiditid.se/gtfs-rt/${operator}/alerts-v1`);
  const stale = new Request(`https://cache.alltiditid.se/gtfs-rt/${operator}/alerts-stale-v1`);
  const read = async (req) => {
    const hit = await cacheGet(req);
    if (!hit) return null;
    try {
      return await hit.json();
    } catch {
      return null;
    }
  };
  const cached = await read(fresh);
  if (cached) return cached;
  const old = async () => (await read(stale)) || [];
  if (!mayFetch || !(await allowCall(context && context.env, 'gtfsrt-alerts', GTFS_ALERTS_DAILY_LIMIT))) return old();
  try {
    const res = await upstreamFetch(
      `https://opendata.samtrafiken.se/gtfs-rt-sweden/${operator}/ServiceAlertsSweden.pb?key=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) throw new Error(`ServiceAlerts ${res.status}`);
    const items = alertItems(readServiceAlerts(new Uint8Array(await res.arrayBuffer())), operator, meta[1], meta[2], Date.now());
    const body = JSON.stringify(items);
    await cachePut(fresh, new Response(body, { headers: { 'Cache-Control': `max-age=${ALERTS_TTL}` } }), context);
    await cachePut(stale, new Response(body, { headers: { 'Cache-Control': `max-age=${ALERTS_STALE_TTL}` } }), context);
    return items;
  } catch {
    status.failed = (status.failed || 0) + 1;
    return old();
  }
}

/** Fas och slut räknas om med aktuell tid: cachade listor kan ha det som hunnit ta slut. */
function refreshPhase(list, now) {
  return (list || []).filter((d) => !(d.end < now)).map((d) => ({ ...d, phase: d.start > now + 30 * 60_000 ? 'planned' : 'now' }));
}

/**
 * Alla störningslistor för hela landet. `regional`: vilka regionala operatörer som får hämtas
 * (övriga bara ur cachen). Används av sidan Störningar och av reseplaneraren.
 */
async function gatherDisruptions(env, context, { regional = ALERT_OPERATORS.map((o) => o[0]) } = {}) {
  const now = Date.now();
  const key = env && env.TRAFIKVERKET_API_KEY;
  const gtfsKey = gtfsKeyFrom(env).value;
  const st = { tv: {}, sl: {}, vt: {}, smhi: {}, reg: {}, kris: {} };
  const safe = (p) => p.catch(() => null);
  const [crisis, stations, rail, sl, vt, weather, ...regionalLists] = await Promise.all([
    safe(fetchCrisis(context, st.kris)),
    key ? safe(fetchTrafikverketStations(key, context)) : [],
    key ? safe(fetchTrainMessages(key, context, st.tv)) : ((st.tv.missing = true), []),
    safe(fetchSlDeviations(context, st.sl)),
    safe(fetchVtSituations(env, context, st.vt)),
    safe(fetchWeatherWarnings(context, st.smhi)),
    ...ALERT_OPERATORS.map(([op]) => (gtfsKey ? safe(operatorAlerts(gtfsKey, op, context, regional.includes(op), st.reg)) : [])),
  ]);
  if (!gtfsKey) st.reg.missing = true;
  const name = stationNamer(stations || []);
  const bySig = new Map((stations || []).map((s) => [s.signature, s]));
  const items = sortItems([
    ...railItems(rail || [], name, now, (sig) => bySig.get(sig) || null),
    ...refreshPhase(sl, now),
    ...refreshPhase(vt, now),
    ...refreshPhase(regionalLists.flat(), now),
    ...weatherItems(weather || [], now),
    ...(crisis || []),
  ]);
  const source = (label, s, list) => ({ name: label, ok: !s.failed && !s.missing && list !== null, ...(s.missing ? { missing: true } : {}) });
  return {
    items,
    stations: stations || [],
    sources: [
      source('Trafikverket', st.tv, rail),
      source('SL', st.sl, sl),
      source('Västtrafik', st.vt, vt),
      // Regionala bolag: fel bara om fler än hälften inte svarade.
      { name: 'Regionala trafikbolag', ok: !st.reg.missing && !((st.reg.failed || 0) > ALERT_OPERATORS.length / 2), ...(st.reg.missing ? { missing: true } : {}) },
      source('SMHI', st.smhi, weather),
      source('Krisinformation', st.kris, crisis),
    ],
    now,
  };
}

/**
 * GET action=disruptions: sidan Störningar. Allt kommer ur listor för hela landet
 * (cachade 2–20 min), så antalet anrop beror inte på antalet besökare. Varje källa
 * får fela för sig; sidan säger då vilken som inte svarar i stället för att vara tom.
 */
const DISRUPTIONS_SAVED_SECONDS = 6 * 3600;
async function handleDisruptions(env, context) {
  const { items, sources, now } = await gatherDisruptions(env, context);
  const saved = new Request('https://cache.alltiditid.se/storningar-sparad-v1');
  const down = sources.filter((s) => !s.ok && !s.missing).map((s) => s.name);
  let shown = items;
  let shownSources = sources;
  if (down.length) {
    // En källa svarar inte: visa dess senaste lista (högst 6 h gammal) i stället för ingenting.
    try {
      const hit = await cacheGet(saved);
      const old = hit ? await hit.json() : null;
      if (old && Array.isArray(old.items)) {
        const fromOld = old.items.filter((d) => down.includes(d.region ? 'Regionala trafikbolag' : d.from));
        shown = sortItems([...items, ...refreshPhase(fromOld, now)]);
        shownSources = sources.map((s) => (down.includes(s.name) ? { ...s, savedAt: old.updatedAt } : s));
      }
    } catch {
      // Utan sparad lista.
    }
  } else {
    await cachePut(
      saved,
      new Response(JSON.stringify({ items, updatedAt: new Date(now).toISOString() }), { headers: { 'Cache-Control': `max-age=${DISRUPTIONS_SAVED_SECONDS}` } }),
      context
    );
  }
  return jsonResponse({ items: shown, sources: shownSources, updatedAt: new Date(now).toISOString() }, 200, { 'Cache-Control': 'public, max-age=60' });
}

async function route(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || 'departures';

  // Egna mätpunkter (lib/track.ts): inga kakor, inget id, bara namn och tal per dygn.
  if (action === 'event') return await handleEvent(request, env);
  if (action === 'stats') return await handleStats(url, env);
  if (action === 'waitlist') return await handleWaitlist(request, env);
  if (action === 'feedback') return await handleFeedback(request, env);

  // Flyg, kötider och lånecyklar kräver inga Trafiklab-nycklar.
  try {
    if (action === 'disruptions') return await handleDisruptions(env, context);
    if (action === 'flights') return await handleFlights(url, env, context);
    if (action === 'waittimes') return await handleWaitTimes(url, env, context);
    if (action === 'queueforecast') return await handleQueueForecast(url, env, context);
    // Platser (OpenStreetMap) kräver ingen Trafiklab-nyckel, så förslagen fungerar även i förhandsversioner.
    if (action === 'places') return await handlePlaces(url, env, context);
    if (action === 'mobility') return await handleMobility(url, context);
    if (action === 'trivia') return await handleTrivia(url, context);
    if (action === 'ankomststatistik') return await handleArrivalStats(url, env, context);
    if (action === 'tagstatistik') return await handleTrainStatsCollect(env);
    if (action === 'tagsidor') return await handleTrainPageBuild(env, context);
    if (action === 'punctuality') return await handlePunctuality(url, env, context);
    if (action === 'rain') return await handleRain(url, context);
    if (action === 'drive') return await handleDrive(request, env, context);
    if (action === 'ferryroad') return await handleFerryRoad(url, env, context);
    // Utlandsfärjornas hamnar (Digitraffic) kräver ingen nyckel, så de fungerar även i förhandsversioner.
    if (action === 'board' && String(url.searchParams.get('stopId') || '').startsWith(SEA_PREFIX)) return await handleSeaBoard(url, context);
    if (action === 'board' && String(url.searchParams.get('stopId') || '').startsWith(SWEDISH_PORT_PREFIX)) return await handleSwedishFerryBoard(url, context);
    // Norge (Entur) och Finland (Digitraffic, Digitransit) har egna källor utan Trafiklab-nyckel.
    if (action === 'board' && isNordicStop(url.searchParams.get('stopId'))) return await handleNordicBoard(url, env, context);
    // Danmark: tidtabellen ur sajtens egna filer (Rejseplanens GTFS), ingen nyckel.
    if (action === 'board' && String(url.searchParams.get('stopId') || '').startsWith(DK_PREFIX)) return await handleDanishBoard(url, env);
  } catch {
    return jsonResponse({ error: 'Ett fel uppstod vid hämtning av trafikdata.' }, 500);
  }

  const keys = {
    realtime: env.TRAFIKLAB_REALTIME_API_KEY,
    resrobot: env.TRAFIKLAB_RESROBOT_KEY || env.TRAFIKLAB_API_KEY || env.TRAFIKLAB_REALTIME_KEY,
    trafikverket: env.TRAFIKVERKET_API_KEY,
    // GTFS Sweden 3 Realtime: fordonens GPS-läge i Hela resan.
    gtfsRt: gtfsKeyFrom(env).value,
    vasttrafikKey: env.VASTTRAFIK_KEY,
    vasttrafikSecret: env.VASTTRAFIK_SECRET,
  };

  if (!keys.realtime && !keys.resrobot) {
    return jsonResponse(
      {
        error:
          'Ingen Trafiklab-nyckel hittades i Cloudflare (TRAFIKLAB_REALTIME_API_KEY eller TRAFIKLAB_RESROBOT_KEY).',
      },
      500
    );
  }

  try {
    if (action === 'search') {
      const searchKey = searchCacheKey(url);
      const cachedSearch = await cacheGet(searchKey);
      if (cachedSearch) return cachedSearch;
      const found = await handleSearch(url, keys, context);
      if (found.status === 200) {
        const body = await found.text();
        const fresh = new Response(body, {
          status: 200,
          headers: { ...JSON_HEADERS, 'Cache-Control': `public, max-age=${SEARCH_CACHE_SECONDS}` },
        });
        await cachePut(searchKey, fresh.clone(), context);
        return fresh;
      }
      return found;
    }
    if (action === 'train') {
      return await handleTrain(url, keys, context);
    }
    if (action === 'trip') {
      return await handleTrip(url, keys, context);
    }
    if (action === 'findtrip') {
      return await handleFindTrip(url, keys, context);
    }
    if (action === 'status') {
      // Felsökningssida: gör ett GTFS-anrop, så bara med statistiknyckeln.
      if (!(await statsKeyOk(url.searchParams.get('k'), env))) return jsonResponse({ error: 'Hittades inte.' }, 404);
      return await handleStatus(keys, context);
    }
    if (action === 'connections') {
      return await handleConnections(url, keys, context);
    }
    if (action === 'nearby') {
      return await handleNearby(request, keys, context);
    }
    if (action === 'plan') {
      return await handlePlan(request, keys, context);
    }
    if (action === 'area') {
      return await handleArea(request, context);
    }

    // Avgångstavlor cachas kort i Cloudflare så att automatisk uppdatering
    // från många besökare inte äter upp API-kvoten.
    const boardUrl = boardRequestUrl(url);
    const cacheKey = new Request(boardUrl.toString(), { method: 'GET' });
    const cached = await cacheGet(cacheKey);
    if (cached) return cached;

    // Sparad kopia för när källorna inte svarar eller kvoten är slut (inte för tavlor
    // med vald tid). Då visas senast kända tavla med sin tid i stället för en tom sida.
    const live = !boardUrl.searchParams.get('time');
    const savedKey = cacheKeyFor('tavla-sparad', encodeURIComponent(boardUrl.search));
    const response = await handleBoard(boardUrl, keys, context);
    if (response.status === 200) {
      await cachePut(cacheKey, response.clone(), context);
      const body = live ? await response.clone().text() : '';
      // En tavla där någon del inte svarade ersätter inte den sparade hela tavlan.
      if (live && !/"partial":\[/.test(body)) {
        await cachePut(
          savedKey,
          new Response(body, {
            headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${BOARD_SAVED_SECONDS}` },
          }),
          context
        );
      }
      return response;
    }
    if (live && response.status >= 500) return await savedBoardOr(savedKey, response);
    return response;
  } catch {
    return jsonResponse({ error: 'Ett fel uppstod vid hämtning av trafikdata.' }, 500);
  }
}
