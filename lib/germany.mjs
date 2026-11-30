/**
 * Tyskland: DB:s tåg i realtid ur DB Timetables (DB API Marketplace). Kräver gratis nycklar
 * DB_CLIENT_ID och DB_API_KEY; utan dem syns inga tyska stationer. Tiderna i DB:s svar är
 * tysk tid, som är samma som svensk. Rena funktioner, testade i test/germany.test.mjs.
 */
import { foldName, nordicRow, tidyRows } from './nordicRow.mjs';

export const DE_PREFIX = 'de:';
export const DB_TIMETABLES = 'https://apis.deutschebahn.com/db-api-marketplace/apis/timetables/v1';
export const DB_CREDIT = 'Källa: Deutsche Bahn (DB Timetables)';

function decode(s) {
  return String(s || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');
}

function attrs(tag) {
  const out = {};
  for (const m of String(tag).matchAll(/\b([a-z]+)="([^"]*)"/gi)) out[m[1]] = decode(m[2]);
  return out;
}

/** "de:8002549" → "8002549" (EVA-nummer), annars ''. */
export function evaOf(stopId) {
  const id = String(stopId || '').slice(DE_PREFIX.length);
  return /^\d{6,8}$/.test(id) ? id : '';
}

/** DB:s tid "2612011030" (ÅÅMMDDTTmm, tysk tid) → "2026-12-01T10:30". */
export function dbTime(t) {
  const m = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(t || ''));
  return m ? `20${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : '';
}

/** Alla <s>-block i ett svar: { id, tl, ar, dp, msgs }. */
export function parseStops(xml) {
  const out = [];
  for (const m of String(xml || '').matchAll(/<s\b([^>]*)>([\s\S]*?)<\/s>/g)) {
    const id = attrs(m[1]).id;
    if (!id) continue;
    const body = m[2];
    const one = (tag) => {
      const t = new RegExp(`<${tag}\\b([^>]*?)/?>`).exec(body);
      return t ? attrs(t[1]) : null;
    };
    out.push({ id, tl: one('tl'), ar: one('ar'), dp: one('dp') });
  }
  return out;
}

/** /station/{namn} → sökträffar för tyska stationer som börjar som sökningen. */
export function dbStationHits(xml, q, limit = 2) {
  const query = foldName(q);
  if (query.length < 4) return [];
  const out = [];
  for (const m of String(xml || '').matchAll(/<station\b([^>]*)\/?>/g)) {
    const a = attrs(m[1]);
    if (!a.eva || !a.name || !/^\d{6,8}$/.test(a.eva)) continue;
    if (!foldName(a.name).startsWith(query)) continue;
    out.push({ id: `${DE_PREFIX}${a.eva}`, name: a.name, place: 'Tyskland', modes: ['Tåg'] });
    if (out.length >= limit) break;
  }
  return out;
}

const REGIONAL = /^(RE|RB|S|IRE|MEX|HBX|NBE|ERB|ERX|ODEG|BRB|RS)$/i;

/**
 * Plan (en eller flera timmar) och ändringar (fchg) → tavelrader. Ändringarna ger ny tid (ct),
 * nytt spår (cp) och inställt (cs="c").
 */
export function dbBoard(planXmls, changesXml, direction, nowLocal) {
  const arrivals = direction === 'arrivals';
  const key = arrivals ? 'ar' : 'dp';
  const changes = new Map(parseStops(changesXml).map((s) => [s.id, s[key] || {}]));
  const seen = new Set();
  const rows = [];
  for (const xml of planXmls) {
    for (const s of parseStops(xml)) {
      const ev = s[key];
      if (!ev || !ev.pt || seen.has(s.id)) continue;
      seen.add(s.id);
      const ch = changes.get(s.id) || {};
      const path = String(ch.cpth || ev.ppth || '').split('|').filter(Boolean);
      const other = arrivals ? path[0] : path[path.length - 1];
      if (!other) continue;
      const kind = String(s.tl?.c || '').trim();
      const number = String(s.tl?.n || '').trim();
      const line = String(ev.l || '').trim();
      const local = REGIONAL.test(kind);
      const plannedLocal = dbTime(ev.pt);
      const changedLocal = dbTime(ch.ct);
      if (!plannedLocal) continue;
      rows.push(
        nordicRow(
          {
            id: `de-${s.id}`,
            line: local && line ? `${kind} ${line}` : `${kind || 'Tåg'} ${number}`.trim(),
            trainNumber: number,
            operator: 'DB',
            destination: other,
            // Lokal tid utan zon: nordicRow får identitetsomvandlingen nedan.
            planned: plannedLocal,
            expected: changedLocal || '',
            realtime: Boolean(changedLocal),
            cancelled: ch.cs === 'c' || ev.cs === 'c',
            track: ch.cp || ev.pp ? `Spår ${ch.cp || ev.pp}` : '',
            mode: kind === 'S' ? 'commuter' : 'train',
          },
          direction,
          (t) => t
        )
      );
    }
  }
  return tidyRows(rows, nowLocal);
}
