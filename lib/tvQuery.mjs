/**
 * Hjälp för anrop till Trafikverkets API.
 *
 * Trafikverket svarar 400 när en fråga inte godtas (fel schemaversion, okänt fält).
 * Det är samma svar varje gång, så en sådan fråga ska inte skickas om vid varje
 * besök. Och i felräkningen ska det synas vilken objekttyp som inte godtogs.
 */

/** "RoadCondition 1.2" ur en fråga, eller två typer om frågan har flera. Tom sträng om inget hittas. */
export function tvQueryLabel(body) {
  if (typeof body !== 'string') return '';
  const seen = [];
  const re = /<QUERY\b[^>]*>/g;
  let m;
  while ((m = re.exec(body)) && seen.length < 2) {
    const type = /objecttype="([A-Za-z]+)"/.exec(m[0]);
    if (!type) continue;
    const version = /schemaversion="([0-9.]+)"/.exec(m[0]);
    const label = version ? `${type[1]} ${version[1]}` : type[1];
    if (!seen.includes(label)) seen.push(label);
  }
  return seen.join(', ');
}

/** Minns frågor som Trafikverket avvisat, så att de inte skickas om förrän efter ttlMs. */
export function createBadQueryMemo(ttlMs = 6 * 3600 * 1000, max = 50) {
  const bad = new Map();
  return {
    isBad(query, now = Date.now()) {
      const at = bad.get(query);
      if (at === undefined) return false;
      if (now - at < ttlMs) return true;
      bad.delete(query);
      return false;
    },
    mark(query, now = Date.now()) {
      if (bad.size >= max) bad.delete(bad.keys().next().value);
      bad.set(query, now);
    },
    size() {
      return bad.size;
    },
  };
}
