/**
 * Krisinformation.se (MCF, öppet API utan nyckel): myndigheternas råd om trafiken vid snökaos,
 * storm och liknande, t.ex. "Trafikverket avråder från resor". Bara nyheter som rör resor och
 * som publicerats det senaste dygnet (backendpanelen runda 2, 9 dec 2026).
 * Rena funktioner, test i test/backendpanel3.test.mjs.
 */

export const KRIS_URL = 'https://api.krisinformation.se/v3/news?days=1&allCounties=true';

const TRAVEL_RE = /trafik|tåg|järnväg|väg(ar|en)?\b|flyg|färj|kollektivtrafik|resa|resor|avråd|halka|snö|storm|översvämning|ras\b|skred/i;

const arr = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

/** Krisinformations nyheter → störningsposter för sidan Störningar (från 'Krisinformation'). */
export function crisisItems(news, now = Date.now()) {
  const out = [];
  for (const n of arr(news)) {
    if (!n) continue;
    const title = String(n.Headline || n.headline || '').trim();
    const text = String(n.Preamble || n.preamble || '').replace(/\s+/g, ' ').trim();
    if (!title || !TRAVEL_RE.test(`${title} ${text}`)) continue;
    const published = Date.parse(n.Published || n.published || n.Updated || '');
    if (Number.isFinite(published) && now - published > 36 * 3600_000) continue;
    const areas = arr(n.Area || n.area).map((a) => String((a && (a.Description || a.description)) || '').trim()).filter(Boolean);
    const id = String(n.Identifier || n.identifier || n.Id || title);
    out.push({
      id: `kris:${id}`,
      from: 'Krisinformation',
      title,
      text: text.length > 260 ? `${text.slice(0, 257).replace(/\s+\S*$/, '')}…` : text,
      lines: ['Råd'],
      stops: areas,
      ...(Number.isFinite(published) ? { start: published } : {}),
      phase: 'now',
      severity: 3,
      ...(n.Web || n.web ? { url: String(n.Web || n.web) } : {}),
    });
  }
  return out.slice(0, 5);
}

/** Gäller rådet hela landet (inget län eller "Sverige")? Då syns det även på tavlorna. */
export function isNational(item) {
  return !item.stops.length || item.stops.some((s) => /^(hela\s+)?sverige$/i.test(s));
}
