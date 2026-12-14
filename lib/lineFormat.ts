import { coachBrand } from './coachOperators.mjs';
import { isRouteName } from './lineNames.mjs';
import type { Departure } from './types';
import { parseStockholm } from './sweTime.mjs';

/** Längre fram än så här visas klockslag i stället för "N min". */
export const COUNTDOWN_MAX_MIN = 60;

/** 'YYYY-MM-DDTHH:MM' i svensk tid → millisekunder, eller null. Oberoende av telefonens tidszon. */
export function parseLocal(value?: string): number | null {
  return parseStockholm(value);
}

/** Kort linjebeteckning för märket: "17", "160", "41"; annars första ordet ("Tåg"). */
export function lineBadge(line: string): string {
  const trimmed = line.trim();
  const parts = trimmed.split(/\s+/);
  const last = parts[parts.length - 1] || '';
  if (/^[0-9A-ZÅÄÖ]{1,4}$/i.test(last) && parts.length > 1) return last;
  if (/^[0-9A-ZÅÄÖ]{1,4}$/i.test(trimmed)) return trimmed;
  return parts[0] || trimmed;
}

/**
 * Vissa trafikbolag lägger produktnamnet först i destinationen ("SkåneExpressen Sjöbo").
 * Delar upp det, så att målet står som mål och produkten bredvid linjen.
 */
const PRODUCT_PREFIXES = ['SkåneExpressen'];
export function splitProduct(destination: string): { product: string; place: string } {
  const d = String(destination || '').trim();
  for (const p of PRODUCT_PREFIXES) {
    if (d.startsWith(`${p} `) && d.length > p.length + 1) return { product: p, place: d.slice(p.length + 1).trim() };
  }
  return { product: '', place: d };
}

/** Linjens namn utan beteckningen, t.ex. "Gröna linjen", "Buss", "Arlanda Express". */
export function lineName(line: string, badge: string): string {
  const trimmed = line.trim();
  const name = trimmed.endsWith(` ${badge}`) ? trimmed.slice(0, -badge.length - 1) : trimmed;
  return name === badge ? '' : name;
}

/** Bolagets namn som det står på skylten: "SJ AB" → "SJ", "FlixBus Sverige AB" → "FlixBus". */
export function operatorShort(operator?: string): string {
  const o = String(operator || '').trim();
  if (!o || /^trafikoperatör$|^trafikverket$/i.test(o)) return '';
  // SL:s entreprenörer för tunnelbanan och pendeltågen heter SL för resenären (N12).
  if (/^connecting stockholm|^mtr (tunnelbanan|pendeltågen|tech)/i.test(o)) return 'SL';
  return o.replace(/\s+(sverige\s+)?ab$/i, '').replace(/\s+sverige$/i, '').trim();
}

/** Är namnet en sträcka ("Oslo - Arlanda - Stockholm") i stället för ett linjenamn? Samma regel som servern. */
function isRoute(name: string): boolean {
  return isRouteName(name);
}

/**
 * Undertiteln på en avgångsrad, samma sorts ord för samma sorts trafik: linjen
 * ("Gröna linjen", "Pendeltåg", "SJ Regional", "Arlanda Express"). Tåg som bara heter
 * "Tåg" och långa sträckor ("850 Oslo - Arlanda - Stockholm") får bolaget i stället,
 * t.ex. "SJ" och "Vy bus4you" (juryn, runda 3).
 */
export function rowLineName(item: Pick<Departure, 'line' | 'transportMode'> & { operator?: string }, badge: string): string {
  let name = lineName(item.line, badge);
  if (/^Ø\s/.test(name)) return 'Öresundståg';
  if (name.startsWith(`${badge} `)) name = name.slice(badge.length + 1).trim();
  // Fjärrbussar heter bolaget, inte "Buss": "FlixBus 690", "Vy bus4you 400".
  const brand = coachBrand(item.operator);
  if (brand && (isRoute(name) || /^(expressbuss\s+)?buss$|^tåg$/i.test(name))) return brand;
  const vague = (item.transportMode === 'train' && /^tåg$/i.test(name)) || isRoute(name);
  if (!vague) return name;
  return operatorShort(item.operator) || (item.transportMode === 'bus' ? 'Buss' : 'Tåg');
}

/** Klockslaget avgången väntas gå: ny tid om försenad, annars ordinarie. */
export function clockFor(item: Departure): string {
  if (item.status === 'cancelled') return item.scheduledTime;
  return item.newTime || item.estimatedTime || item.scheduledTime;
}

/** "Nu", "7 min" eller klockslag om det är långt dit (eller tiden saknas). */
export function countdownFor(item: Departure, now: number): string {
  const clock = clockFor(item);
  if (item.status === 'cancelled') return item.scheduledTime;
  const expected = parseLocal(item.expectedAt);
  if (expected === null) return clock;
  const minutes = Math.floor((expected - now) / 60000);
  if (minutes >= COUNTDOWN_MAX_MIN) return clock;
  return minutes <= 0 ? 'Nu' : `${minutes} min`;
}

/**
 * Nyckel för "per linje": samma linje mot samma mål. Tåg har ett nummer per tur,
 * så de grupperas på tågslag i stället ("SJ Snabbtåg", "Pendeltåg 41" behåller sin linje).
 */
export function groupKey(item: Departure): string {
  const badge = lineBadge(item.line);
  // Pågatåg har också ett nummer per tur ("Pågatåg 1125"); pendeltågens linjer har två siffror.
  const trainNumber = (item.transportMode === 'train' || item.transportMode === 'commuter') && /^\d{3,6}$/.test(badge);
  const line = trainNumber ? lineName(item.line, badge) || 'Tåg' : item.line;
  return `${line}|${item.destination}`;
}

/** Första ordet i målet, för att se att två turer går mot samma ort ("Uddevalla C", "Uddevalla central"). */
function townOf(destination: string): string {
  return String(destination || '').trim().split(/[\s,]+/)[0].toLocaleLowerCase('sv-SE');
}

/**
 * En tidigare tur av samma linje mot samma ort som väntar på ny tid. Din avgång hoppar över den
 * (den har ingen tid), men tavlan visar den överst: då ska kortet säga varför det visar en annan tur.
 */
export function pendingEarlierFor(pickId: string, departures: Departure[]): Departure | null {
  const index = departures.findIndex((d) => d.id === pickId);
  if (index <= 0) return null;
  const pick = departures[index];
  // Tåg har ett nummer per tur ("Västtågen 63782"): jämför tågslaget utan numret.
  const lineOf = (d: Departure) => (d.transportMode === 'train' ? d.line.replace(/\s+\d{3,6}$/, '') : d.line);
  const line = lineOf(pick);
  const town = townOf(pick.destination);
  for (let i = 0; i < index; i++) {
    const d = departures[i];
    if (d.pending && d.status !== 'cancelled' && lineOf(d) === line && townOf(d.destination) === town) return d;
  }
  return null;
}

/** Linjens färg som fylld bricka: bakgrund och textfärg som klarar 4,5:1 mot varandra. */
export type LineSwatch = { bg: string; fg: string };

const WHITE = '#ffffff';
const NIGHT = '#111111';

/*
 * SL:s tunnelbana och pendeltåg. Nyanserna är något mörkare än SL:s skyltfärger,
 * så att vit text på brickan klarar 4,5:1 (röd 5,9:1, grön 4,8:1, blå 5,1:1).
 * Pendeltågets rosa har svart text (7,5:1).
 */
const SL_RED: LineSwatch = { bg: '#c8102e', fg: WHITE };
const SL_GREEN: LineSwatch = { bg: '#00843d', fg: WHITE };
const SL_BLUE: LineSwatch = { bg: '#0072bc', fg: WHITE };
const SL_COMMUTER: LineSwatch = { bg: '#ec619f', fg: NIGHT };

/*
 * Göteborgs spårvagnar har en färg per linje på skyltar och kartor. Ungefärliga nyanser,
 * med svart eller vit text efter vad som ger bäst kontrast.
 */
const GBG_TRAM: Record<string, LineSwatch> = {
  '1': { bg: '#ffffff', fg: NIGHT },
  '2': { bg: '#ffe14d', fg: NIGHT },
  '3': { bg: '#0057a0', fg: WHITE },
  '4': { bg: '#00813f', fg: WHITE },
  '5': { bg: '#d0103a', fg: WHITE },
  '6': { bg: '#f58220', fg: NIGHT },
  '7': { bg: '#8a5a2b', fg: WHITE },
  '8': { bg: '#6f2c91', fg: WHITE },
  '9': { bg: '#7cc6ea', fg: NIGHT },
  '10': { bg: '#c4d82e', fg: NIGHT },
  '11': { bg: '#111111', fg: WHITE },
};

/**
 * Linjens egen färg, där färgen är en del av hur resenärer känner igen linjen:
 * SL:s tunnelbana (röd, grön, blå) och pendeltåg, och Göteborgs spårvagnar.
 * Färgen fyller brickan men bär aldrig information ensam; numret står alltid i den.
 */
export function lineSwatch(item: Pick<Departure, 'line' | 'transportMode'> & { operator?: string }): LineSwatch | null {
  const line = item.line.toLowerCase();
  if (line.startsWith('gröna linjen')) return SL_GREEN;
  if (line.startsWith('röda linjen')) return SL_RED;
  if (line.startsWith('blå linjen')) return SL_BLUE;
  if (line.startsWith('pendeltåg')) return SL_COMMUTER;
  const n = line.match(/\d+/)?.[0] || '';
  // Tunnelbanan utan linjenamn, bara nummer: 10–11 blå, 13–14 röd, 17–19 grön.
  if (item.transportMode === 'subway') {
    const num = Number(n);
    if (num === 10 || num === 11) return SL_BLUE;
    if (num === 13 || num === 14) return SL_RED;
    if (num >= 17 && num <= 19) return SL_GREEN;
  }
  // Blåbussarna i Stockholms innerstad (1–4 och 6). Bara när SL står som trafikbolag, eftersom andra städer har samma nummer.
  if (item.transportMode === 'bus' && /\bSL\b|storstockholms lokaltrafik/i.test(item.operator || '') && ['1', '2', '3', '4', '6'].includes(n) && /^(buss\s*)?\d+$/i.test(item.line.trim())) {
    return SL_BLUE;
  }
  // Spårvagn i Göteborg: bara när trafikbolaget är känt, eftersom Stockholm och Norrköping har samma nummer.
  if (item.transportMode === 'tram' && /västtrafik|göteborgs spårväg/i.test(item.operator || '')) {
    return GBG_TRAM[n] || null;
  }
  return null;
}

/** Linjens färg som en enda färg (för kanter och prickar), eller null. */
export function lineColor(item: Pick<Departure, 'line' | 'transportMode'> & { operator?: string }): string | null {
  return lineSwatch(item)?.bg || null;
}

/** Spårtrafik får fylld bricka, buss och båt kontur. */
export function isRailMode(mode?: string): boolean {
  return mode === 'train' || mode === 'commuter' || mode === 'subway' || mode === 'tram';
}

/**
 * Avvikelsetexten som raden visar. Trafikverkets "Ny tid saknas" står på tåg som går i tid
 * (alla Västtåg från Göteborg C 28 nov) och på tåg som står kvar, där tidskolumnen redan säger
 * "Väntar på ny tid". Den delen tas bort; resten ("Buss 32A") står kvar (UX-revisionen, fynd 10).
 */
export function shownDeviation(d: Pick<Departure, 'deviation' | 'status'>): string {
  const text = String(d.deviation || '').trim();
  if (!text) return '';
  if (d.status === 'cancelled' && /^inställd$/i.test(text)) return '';
  return text
    .split(/\s*[•·]\s*/)
    // "Inväntar avgång/ankomst" säger tidskolumnen redan (veckosvepet 14 dec: raden sade två saker).
    .filter((part) => part && !/^(ny tid saknas|inväntar (avgång|ankomst))\.?$/i.test(part))
    .join(' · ');
}

/**
 * Från så här många minuter får en försening larmfärg, varningstriangel och överstruken tid.
 * Servern märker tåg försenade från första minuten (som stationsskyltarna), men en minut
 * ska inte se ut som ett larm (UX-revisionen, fynd 7). Under gränsen visas väntad tid lugnt.
 */
export const ALARM_DELAY_MIN = 3;
export function isAlarmDelay(d: Pick<Departure, 'status' | 'delayMinutes'>): boolean {
  return d.status === 'delayed' && (d.delayMinutes || 0) >= ALARM_DELAY_MIN;
}

/** 180 m, 1,2 km, 6 km: avståndet till en hållplats, samma på Hem och i kortet överst. */
export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return m < 10_000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 1000)} km`;
}
