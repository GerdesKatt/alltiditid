// Bygger Danmarks tidtabeller (public/danmark/) ur Rejseplanens öppna GTFS (CC BY 4.0).
// Körs före `next build` på Cloudflare (CF_PAGES är satt). Filen är cirka 50 MB och ändras
// ungefär varannan vecka; den hämtas vid varje bygge, så den checkas inte in.
//
// Går hämtningen inte stoppas INTE bygget: sajten byggs utan Danmark, som då svarar
// "Danmarks tidtabeller saknas just nu" tills nästa bygge.
//
// Användning:
//   node scripts/build-denmark.mjs              hämtar på Cloudflare, annars hoppar den över
//   DANMARK=1 node scripts/build-denmark.mjs    hämtar ändå (lokalt)
//   node scripts/build-denmark.mjs GTFS.zip     bygger från en nedladdad fil

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import {
  DK_GTFS_URL,
  DK_MODES,
  baseStopName,
  daysHex,
  foreignStop,
  modeBit,
  searchKeys,
  shardOf,
  swedishName,
} from '../lib/denmark.mjs';

const OUT = new URL('../public/danmark/', import.meta.url);
/** Högst så här många dagar framåt (filen brukar räcka knappt tre månader). */
const MAX_DAYS = 100;
/** Hållplatser med samma namn närmare än så här slås ihop till en tavla (båda sidor av gatan). */
const MERGE_METERS = 400;


/** ZIP-filens delar: { namn: () => Buffer }. Bara "deflate" och "stored", som GTFS-filer. */
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('inte en zip-fil');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('trasig zip-katalog');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (size === 0xffffffff || local === 0xffffffff) throw new Error('zip64 stöds inte');
    entries[name.split('/').pop()] = () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new Error(`okänd komprimering ${method}`);
    };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** En CSV-rad → fält (citattecken och "" hanteras). */
function splitCsv(line) {
  const out = [];
  let i = 0;
  while (i <= line.length) {
    if (line[i] === '"') {
      let s = '';
      i++;
      while (i < line.length) {
        if (line[i] === '"') {
          if (line[i + 1] === '"') {
            s += '"';
            i += 2;
          } else {
            i++;
            break;
          }
        } else s += line[i++];
      }
      out.push(s);
      i++;
    } else {
      const j = line.indexOf(',', i);
      const end = j < 0 ? line.length : j;
      out.push(line.slice(i, end));
      i = end + 1;
    }
  }
  return out;
}

/** Läser en GTFS-fil rad för rad: onRow(get) där get('kolumn') ger fältet. */
function eachRow(entries, name, onRow) {
  if (!entries[name]) return;
  const text = entries[name]().toString('utf8').replace(/^\uFEFF/, '');
  let pos = text.indexOf('\n');
  const header = splitCsv(text.slice(0, pos).replace(/\r$/, ''));
  const col = Object.fromEntries(header.map((h, i) => [h.trim(), i]));
  let fields = [];
  const get = (k) => (col[k] === undefined ? '' : fields[col[k]] ?? '');
  pos++;
  while (pos < text.length) {
    let end = text.indexOf('\n', pos);
    if (end < 0) end = text.length;
    const line = text.slice(pos, end).replace(/\r$/, '');
    pos = end + 1;
    if (!line) continue;
    fields = splitCsv(line);
    onRow(get);
  }
}

const ymd = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const dayIndex = (start, date) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000);
const toMinutes = (t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
};
const meters = (a, b) => {
  const dLat = (a.lat - b.lat) * 111320;
  const dLon = (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
};

async function download() {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(DK_GTFS_URL, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      return { buf, feed: res.headers.get('last-modified') || '' };
    } catch (err) {
      console.warn(`danmark: Rejseplanen svarade inte (${err.message}), försök ${attempt} av 3`);
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 5000));
    }
  }
  return null;
}

export function build(entries, today = new Date().toISOString().slice(0, 10)) {
  // --- Dagar: calendar + calendar_dates -------------------------------------------------
  const cal = new Map();
  let feedStart = '9999-99-99';
  let feedEnd = '0000-00-00';
  eachRow(entries, 'calendar.txt', (g) => {
    const s = ymd(g('start_date'));
    const e = ymd(g('end_date'));
    if (s < feedStart) feedStart = s;
    if (e > feedEnd) feedEnd = e;
    cal.set(g('service_id'), { s, e, wd: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d) => g(d) === '1'), add: [], del: [] });
  });
  eachRow(entries, 'calendar_dates.txt', (g) => {
    const id = g('service_id');
    const d = ymd(g('date'));
    if (d < feedStart) feedStart = d;
    if (d > feedEnd) feedEnd = d;
    if (!cal.has(id)) cal.set(id, { s: d, e: d, wd: [], add: [], del: [] });
    cal.get(id)[g('exception_type') === '1' ? 'add' : 'del'].push(d);
  });
  // Från i går (nattens turer), högst MAX_DAYS dagar.
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const start = feedStart > yesterday ? feedStart : yesterday;
  const days = Math.max(0, Math.min(MAX_DAYS, dayIndex(start, feedEnd) + 1));
  const svcDays = new Map();
  for (const [id, c] of cal) {
    const on = new Set();
    for (let i = 0; i < days; i++) {
      const date = new Date(Date.parse(`${start}T00:00:00Z`) + i * 86400000);
      const iso = date.toISOString().slice(0, 10);
      const wd = (date.getUTCDay() + 6) % 7;
      if (iso >= c.s && iso <= c.e && c.wd[wd]) on.add(i);
    }
    for (const d of c.add) {
      const i = dayIndex(start, d);
      if (i >= 0 && i < days) on.add(i);
    }
    for (const d of c.del) on.delete(dayIndex(start, d));
    if (on.size) svcDays.set(id, [...on]);
  }

  // --- Hållplatser → platser (samma namn inom MERGE_METERS) -------------------------------
  // Alla hållplatser behövs för namnen (tåget från Malmö C), men bara de danska blir tavlor.
  const stops = new Map();
  eachRow(entries, 'stops.txt', (g) => {
    const id = g('stop_id');
    if (g('location_type') && g('location_type') !== '0') return;
    stops.set(id, { id, name: g('stop_name').trim(), lat: Number(g('stop_lat')), lon: Number(g('stop_lon')) });
  });
  const byBase = new Map();
  for (const s of stops.values()) {
    if (foreignStop(s.id)) continue;
    const base = baseStopName(s.name);
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(s);
  }
  const placeOf = new Map();
  const places = new Map();
  for (const [base, list] of byBase) {
    // Stationen själv (namnet utan tillägg) först, så att den blir platsens id.
    list.sort((a, b) => (a.name === base ? 0 : 1) - (b.name === base ? 0 : 1) || a.id.localeCompare(b.id));
    const groups = [];
    for (const s of list) {
      const g = groups.find((x) => meters(x.anchor, s) <= MERGE_METERS);
      if (g) g.members.push(s);
      else groups.push({ anchor: s, members: [s] });
    }
    for (const g of groups) {
      const place = { id: g.anchor.id, name: base, rows: new Map(), modes: 0, count: 0 };
      places.set(place.id, place);
      for (const m of g.members) placeOf.set(m.id, place);
    }
  }

  // --- Linjer och turer -----------------------------------------------------------------
  const agencies = new Map();
  eachRow(entries, 'agency.txt', (g) => agencies.set(g('agency_id'), g('agency_name').trim()));
  const routes = new Map();
  eachRow(entries, 'routes.txt', (g) => {
    const [mode, word] = DK_MODES[Number(g('route_type'))] || ['bus', 'Linje'];
    const short = (g('route_short_name') || g('route_long_name')).trim();
    routes.set(g('route_id'), { mode, word, short, rail: mode === 'train', operator: agencies.get(g('agency_id')) || '' });
  });
  const trips = new Map();
  eachRow(entries, 'trips.txt', (g) => {
    const svc = g('service_id');
    if (!svcDays.has(svc)) return;
    const route = routes.get(g('route_id'));
    if (!route) return;
    trips.set(g('trip_id'), { route, svc, headsign: g('trip_headsign').trim(), number: g('trip_short_name').replace(/^0+/, '').trim() });
  });

  // --- Hållplatstider, en tur i taget -----------------------------------------------------
  const daysHexOf = new Map();
  const svcHex = (svc) => {
    if (!daysHexOf.has(svc)) daysHexOf.set(svc, daysHex(svcDays.get(svc), days));
    return daysHexOf.get(svc);
  };
  let tripId = null;
  let calls = [];
  const flush = () => {
    const trip = trips.get(tripId);
    if (trip && calls.length > 1) {
      calls.sort((a, b) => a.seq - b.seq);
      const first = calls[0];
      const last = calls[calls.length - 1];
      const from = baseStopName(stops.get(first.stop)?.name || '');
      const to = trip.headsign ? baseStopName(trip.headsign) : baseStopName(stops.get(last.stop)?.name || '');
      const r = trip.route;
      // Tåg: "Tåg IC", "Tåg RE", "Tåg 930R". Bara siffror ("030", "804") säger resenären inget,
      // så då står bara "Tåg" (Skånetrafikens: "Öresundståg") och tågnumret.
      const label = r.rail && /^\d+$/.test(r.short) ? (/skånetrafiken/i.test(r.operator) ? 'Öresundståg' : r.word) : r.short ? `${r.word} ${r.short}` : r.word;
      const lineKey = `${r.mode}|${label}|${r.operator}|${r.rail ? trip.number : ''}`;
      const hex = svcHex(trip.svc);
      calls.forEach((c, i) => {
        const place = placeOf.get(c.stop);
        if (!place) return;
        const dest = c.headsign ? baseStopName(c.headsign) : to;
        const canDep = i < calls.length - 1 && c.pickup !== '1' && dest !== place.name;
        const canArr = i > 0 && c.drop !== '1' && from !== place.name;
        const add = (minutes, flags) => {
          if (minutes < 0) return;
          const key = `${minutes}|${lineKey}|${dest}|${from}|${flags}`;
          const prev = place.rows.get(key);
          if (prev) prev.hex = orHex(prev.hex, hex);
          else place.rows.set(key, { minutes, lineKey, dest, from, flags, hex });
        };
        if (canDep && canArr && c.dep === c.arr) add(c.dep, 3);
        else {
          if (canDep) add(c.dep, 1);
          if (canArr) add(c.arr, 2);
        }
        if (canDep || canArr) {
          place.modes |= modeBit(r.mode);
          place.count++;
        }
      });
    }
    calls = [];
  };
  eachRow(entries, 'stop_times.txt', (g) => {
    const t = g('trip_id');
    if (t !== tripId) {
      if (tripId !== null) flush();
      tripId = t;
    }
    if (!trips.has(t)) return;
    calls.push({
      stop: g('stop_id'),
      seq: Number(g('stop_sequence')),
      arr: toMinutes(g('arrival_time') || g('departure_time')),
      dep: toMinutes(g('departure_time') || g('arrival_time')),
      pickup: g('pickup_type'),
      drop: g('drop_off_type'),
      headsign: g('stop_headsign').trim(),
    });
  });
  flush();

  // --- Filerna ----------------------------------------------------------------------------
  const shards = new Map();
  const search = new Map();
  for (const place of places.values()) {
    if (!place.rows.size) continue;
    const key = shardOf(place.id);
    if (!shards.has(key)) shards.set(key, { start, days, l: [], s: [], v: [], p: {}, idx: { l: new Map(), s: new Map(), v: new Map() } });
    const sh = shards.get(key);
    const intern = (kind, value, make) => {
      const m = sh.idx[kind];
      if (!m.has(value)) m.set(value, sh[kind].push(make(value)) - 1);
      return m.get(value);
    };
    const rows = [...place.rows.values()]
      .sort((a, b) => a.minutes - b.minutes)
      .map((r) => [
        r.minutes,
        intern('l', r.lineKey, (k) => {
          const [mode, label, operator, number] = k.split('|');
          return number ? [mode, label, operator, number] : [mode, label, operator];
        }),
        intern('s', r.dest, (x) => x),
        intern('s', r.from, (x) => x),
        intern('v', r.hex, (x) => x),
        r.flags,
      ]);
    sh.p[place.id] = { n: place.name, r: rows };
    const sv = swedishName(place.name);
    for (const k of searchKeys(place.name, sv)) {
      if (!search.has(k)) search.set(k, []);
      search.get(k).push([place.id, place.name, sv, place.modes, place.count]);
    }
  }
  for (const sh of shards.values()) delete sh.idx;
  return { start, days, shards, search, places: [...places.values()].filter((p) => p.rows.size).length };
}

/** Två dagsträngar (hex) med OR. */
function orHex(a, b) {
  if (a === b) return a;
  let out = '';
  for (let i = 0; i < Math.max(a.length, b.length); i++) out += (parseInt(a[i] || '0', 16) | parseInt(b[i] || '0', 16)).toString(16);
  return out;
}

async function main() {
  const file = process.argv[2];
  if (!file && !process.env.CF_PAGES && !process.env.DANMARK) {
    console.log('danmark: hoppar över (inte på Cloudflare; sätt DANMARK=1 för att hämta)');
    return;
  }
  const t0 = Date.now();
  let buf;
  let feed = '';
  if (file) buf = await readFile(file);
  else {
    const got = await download();
    if (!got) {
      console.warn('danmark: ingen GTFS-fil, sajten byggs utan Danmark');
      return;
    }
    ({ buf, feed } = got);
  }
  const result = build(unzip(buf));
  if (!result.days) {
    console.warn('danmark: filen har inga dagar framåt, sajten byggs utan Danmark');
    return;
  }
  await rm(OUT, { recursive: true, force: true });
  await mkdir(new URL('t/', OUT), { recursive: true });
  await mkdir(new URL('sok/', OUT), { recursive: true });
  let bytes = 0;
  let biggest = 0;
  for (const [key, sh] of result.shards) {
    const text = JSON.stringify(sh);
    bytes += text.length;
    biggest = Math.max(biggest, text.length);
    await writeFile(new URL(`t/${key}.json`, OUT), text);
  }
  for (const [key, list] of result.search) {
    if (!/^[a-z0-9]{2}$/.test(key)) continue;
    await writeFile(new URL(`sok/${key}.json`, OUT), JSON.stringify(list));
  }
  await writeFile(
    new URL('meta.json', OUT),
    JSON.stringify({ start: result.start, days: result.days, built: new Date().toISOString(), feed })
  );
  console.log(
    `danmark: ${result.places} platser, ${result.shards.size} tidtabellsfiler (${(bytes / 1e6).toFixed(1)} MB, störst ${(biggest / 1e6).toFixed(2)} MB), ${result.search.size} sökfiler, ${result.days} dagar från ${result.start}, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB minne`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    // Danmark får aldrig stoppa bygget av resten av sajten.
    console.warn(`danmark: bygget misslyckades (${err.message}), sajten byggs utan Danmark`);
  });
}
