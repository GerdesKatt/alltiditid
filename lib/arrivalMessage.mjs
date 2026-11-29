/**
 * "Dela ankomst" på Mitt tåg-kortet: ett färdigt meddelande till den som hämtar, t.ex.
 *   "Jag är framme i Lund C 18:42 (5 min sent). Sitter på SJ Snabbtåg 537."
 * Tiden är den väntade när det finns realtid, annars tidtabellens (och då sägs inget om i tid).
 * Texten kommer först och länken sist, så att den som inte trycker ändå får beskedet.
 */
export function buildArrivalMessage({ train, stop, scheduled, expected, delay, link }, lang = 'sv') {
  const time = expected || scheduled;
  const late = Number(delay) > 0 ? Math.round(Number(delay)) : 0;
  const live = Boolean(expected);
  if (lang === 'en') {
    const status = late ? ` (${late} min late)` : live ? ' (on time)' : '';
    return `I'll be at ${stop} at ${time}${status}. I'm on ${train}.${link ? ` Picking me up? ${link}` : ''}`;
  }
  const status = late ? ` (${late} min sent)` : live ? ' (i tid)' : '';
  return `Jag är framme i ${stop} ${time}${status}. Sitter på ${train}.${link ? ` Hämtar du? ${link}` : ''}`;
}

/**
 * Hämta-länken (juryn 29 nov 2026): tåg, datum och station, aldrig någons position.
 * Den som får länken ser tåget live och när hen ska åka för att möta det.
 */
export function pickupLink({ number, date, signature, stop }, site = 'https://alltiditid.se') {
  if (!/^\d{1,6}$/.test(String(number || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) || !signature) return '';
  const q = new URLSearchParams({ tag: String(number), datum: String(date), till: String(signature), n: String(stop || '') });
  return `${site}/hamta?${q.toString()}`;
}
