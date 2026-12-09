/**
 * Störningar på järnvägen ur Trafikverkets öppna API (OperativeEvent, tidigare TrainMessage, CC0): signalfel,
 * banarbeten, spårfel och liknande, med vilka stationer som påverkas. Hela landet hämtas
 * en gång och cachas på servern; tavlan visar de meddelanden som rör dess station.
 * Rena funktioner, testade i test/trainmessages.test.mjs.
 */

/** Högst så många järnvägsstörningar på en tavla. */
export const MAX_STATION_MESSAGES = 2;
/** Längre text än så kortas vid en meningsgräns. */
const MAX_TEXT = 260;

const arr = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

/** Stationssignaturer ur ett meddelande, både nya (TrafficImpact) och äldre (AffectedLocation) former. */
function signaturesOf(msg) {
  const out = new Set();
  const add = (loc) => {
    const sig = typeof loc === 'string' ? loc : loc && loc.LocationSignature;
    if (sig) out.add(String(sig).trim());
  };
  arr(msg.AffectedLocation).forEach(add);
  for (const ti of arr(msg.TrafficImpact)) {
    arr(ti && ti.AffectedLocation).forEach(add);
    arr(ti && ti.FromLocation).forEach(add);
    arr(ti && ti.ToLocation).forEach(add);
  }
  return Array.from(out);
}

/** Kortar en lång text vid närmaste meningsslut före gränsen. */
export function shortText(text, max = MAX_TEXT) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const stop = cut.lastIndexOf('. ');
  return stop > max * 0.4 ? cut.slice(0, stop + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
}

/** TrainMessage-svar → [{ id, header, text, reason, signatures, start, end }] som gäller nu. */
export function parseTrainMessages(items, nowMs = Date.now()) {
  const out = [];
  const seen = new Set();
  for (const m of Array.isArray(items) ? items : []) {
    if (!m || m.Deleted) continue;
    const start = Date.parse(m.StartDateTime || '');
    if (Number.isFinite(start) && start > nowMs + 30 * 60_000) continue;
    const end = Date.parse(m.PrognosticatedEndDateTimeTrafficImpact || m.EndDateTime || '');
    if (Number.isFinite(end) && end < nowMs) continue;
    const signatures = signaturesOf(m);
    if (signatures.length === 0) continue;
    const id = String(m.EventId || m.EventID || m.Id || '');
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const reason = String(arr(m.ReasonCode)[0]?.Description || m.ReasonCodeText || '').trim();
    const header = String(m.Header || reason || '').trim();
    const text = shortText(m.ExternalDescription || header);
    if (!text) continue;
    out.push({ id: id || `${header}|${signatures[0]}`, header, text, reason, signatures, ...(Number.isFinite(end) ? { end } : {}) });
  }
  return out;
}

/**
 * OperativeEvent-svar (namespace ols.open, ersätter TrainMessage sedan nov 2026) →
 * samma form som parseTrainMessages. Varje händelse har en eller flera TrafficImpact
 * med ett PublicMessage (rubrik, text, tider) och SelectedSection med påverkade platser.
 */
export function parseOperativeEvents(items, nowMs = Date.now(), horizonMs = 30 * 60_000) {
  const out = [];
  const seen = new Set();
  for (const ev of Array.isArray(items) ? items : []) {
    if (!ev || ev.Deleted) continue;
    const evId = String(ev.EventId || ev.Id || ev.OperativeEventId || '');
    arr(ev.TrafficImpact).forEach((ti, i) => {
      const pm = ti && ti.PublicMessage;
      if (!pm || !pm.Description) return;
      const start = Date.parse(pm.StartDateTime || '');
      // Tavlan visar det som gäller inom en halvtimme; sidan Störningar även det planerade.
      if (Number.isFinite(start) && start > nowMs + horizonMs) return;
      const end = Date.parse(pm.EndDateTime || '');
      if (Number.isFinite(end) && end < nowMs) return;
      const sigs = new Set();
      for (const sec of arr(ti.SelectedSection)) {
        for (const loc of arr(sec && sec.SectionLocation)) {
          if (loc && loc.Affected !== false && loc.Signature) sigs.add(String(loc.Signature).trim());
        }
      }
      const signatures = Array.from(sigs);
      if (signatures.length === 0) return;
      const header = String(pm.Header || '').trim();
      const text = shortText(pm.Description);
      if (!text) return;
      const id = evId ? `${evId}:${i}` : `${header}|${text.slice(0, 40)}|${signatures[0]}`;
      if (seen.has(id)) return;
      seen.add(id);
      out.push({ id, header, text, reason: '', signatures, ...(Number.isFinite(start) ? { start } : {}), ...(Number.isFinite(end) ? { end } : {}) });
    });
  }
  return out;
}

/**
 * Meddelandena som rör en station, som rader för tavlans störningsruta.
 * Det som slutar senast (störst påverkan) först.
 */
export function messagesForStation(messages, signature, max = MAX_STATION_MESSAGES, nowMs = Date.now()) {
  if (!signature) return [];
  const sig = String(signature).trim().toLowerCase();
  return (messages || [])
    // Listan har även planerade störningar (för sidan Störningar); tavlan visar bara det som gäller snart.
    .filter((m) => !(m.start > nowMs + 30 * 60_000))
    .filter((m) => m.signatures.some((s) => s.toLowerCase() === sig))
    .sort((a, b) => (b.end || Infinity) - (a.end || Infinity))
    .slice(0, max)
    .map((m) => ({ id: m.id, text: m.text }));
}
