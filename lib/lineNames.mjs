// Linjenamn och spår i samma form överallt (Skånetrafik och danska tåg skriver dem annorlunda).

/**
 * Är namnet en hel sträcka i stället för ett linjenamn? "Lindängen-Södervärn-Malmö C-Västra hamnen",
 * "Malmö - Veberöd - Sjöbo" och "Ø Kalmar - Växjö - Hässleholm - Malmö - København" är det,
 * "Gröna linjen", "X-tåget" och "Arlanda Express" är det inte.
 */
export function isRouteName(name) {
  const n = String(name || '').replace(/^Ø\s+/, '').trim();
  const parts = n.split(/\s*-\s*/);
  if (parts.length < 2) return false;
  // Korta ortnamn som "Ön" räknas när sträckan har minst tre delar
  // ("Ön-Hyllie-Jägesro-Malmö C-Östra hamnen"). Två delar kräver tre bokstäver, så "X-tåget" står kvar.
  const min = parts.length >= 3 ? 2 : 3;
  return parts.every((p) => p.length >= min && /^\p{Lu}/u.test(p));
}

/**
 * Kort linjenamn: sträckor byts mot trafikslaget ("Buss", "Tåg"), danska Öresundståg
 * ("Ø …") mot "Öresundståg". modeLabel är trafikslagets ord, t.ex. "Buss".
 */
export function shortLineName(name, modeLabel) {
  const raw = String(name || '').trim();
  if (/^Ø\s/.test(raw)) return 'Öresundståg';
  if (isRouteName(raw)) return modeLabel || raw;
  return raw;
}

/** Spår och läge i samma form: "1b" blir "Spår 1b" för spårtrafik och "Läge C" för bussar. */
export function trackText(value, mode) {
  const v = String(value || '').trim();
  if (!v) return '';
  // Platshållare från källan ("x", "-", "?") betyder att spåret inte är bestämt: visa ingenting
  // i stället för "Spår x" (Apple-juryn, punkt 12).
  const bare = v.replace(/^(spår|läge)\s+/i, '');
  if (/^[x?\-–.]+$/i.test(bare)) return '';
  if (/^(spår|läge)\s/i.test(v)) return v;
  const rail = mode === 'train' || mode === 'commuter' || mode === 'subway';
  return `${rail ? 'Spår' : 'Läge'} ${v}`;
}
