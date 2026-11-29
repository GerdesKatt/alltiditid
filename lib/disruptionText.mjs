// Störningstexter som trafikbolagen skickar dem, men bara på ett språk och bara när de säger något.
// SL skickar ofta svenska och engelska i samma text ("Tåg mot Hagsätra avgår från Gullmarsplan.
// Trains bound for Hagsätra depart from Gullmarsplan.") och Västtrafik ibland bara en rubrik
// ("Buss", "Åkareplatsen") (UX-revisionen, fynd 6 och 10).

const EN_WORDS = /\b(the|trains?|buses|bound|depart(s|ure)?|from|is|are|will|please|due to|lift|elevator|platform|closed|read more|instead|towards)\b/i;
const SV_WORDS = /(?:^|[^a-zåäö])(och|från|till|mot|är|går|inte|tåg|buss|avgår|läs mer|hissen|plattformen|ersätts|inställd|på|vid|av|kl)(?=$|[^a-zåäö])/i;

/** Delar texten i meningar och behåller de som är på valt språk. Finns inga sådana: hela texten. */
export function textInLanguage(text, lang = 'sv') {
  const t = String(text || '').trim();
  const sentences = t.split(/(?<=[.!?])\s+(?=[A-ZÅÄÖ])/).map((s) => s.trim()).filter(Boolean);
  if (sentences.length < 2) return t;
  const isEnglish = (s) => EN_WORDS.test(s) && !SV_WORDS.test(s);
  const keep = sentences.filter((s) => (lang === 'en' ? isEnglish(s) : !isEnglish(s)));
  return keep.length ? keep.join(' ') : t;
}

const MEANINGFUL = /inställ|försen|stäng|ersätt|byt|går inte|omled|hiss|rulltrapp|spår|avbrott|stopp|fel|ändr|flytt|olycka|arbete/i;

/** Säger texten något? En eller två ord utan händelse ("Buss", "NE Terminalen") gör det inte. */
export function saysSomething(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  const words = t.split(/\s+/).length;
  return words >= 3 || MEANINGFUL.test(t);
}

// Trafikbolagen skriver i egen person ("chatta med vår trygghetscentral", "Vi ber om ursäkt").
// I vår app läses det som om alltid i tid hade en trygghetscentral, så "vi/vår/oss" blir
// avsändarens namn. Bara hela ord, och bara när vi vet vem som skrev.

/** "SL" → "SL:s", "Västtrafik" → "Västtrafiks", "Skånetrafiken" → "Skånetrafikens", "Kalmar Länstrafik" → "Kalmar Länstrafiks". */
export function genitive(name) {
  const n = String(name || '').trim();
  if (!n) return n;
  if (/^[A-ZÅÄÖ0-9]+$/.test(n)) return /[SXZ]$/.test(n) ? `${n}:` : `${n}:s`;
  if (/[sxz]$/i.test(n)) return n;
  return `${n}s`;
}

function keepCase(word, replacement) {
  return /^[A-ZÅÄÖ]/.test(word) ? replacement.charAt(0).toUpperCase() + replacement.slice(1) : replacement;
}

const L = 'a-zA-ZåäöÅÄÖéÉ';
const word = (w) => new RegExp(`(?<![${L}])(${w})(?![${L}])`, 'gi');

/** Skriver om trafikbolagets "vi/vår/oss" (och "we/our/us") till bolagets namn. */
export function inSenderName(text, from) {
  const t = String(text || '');
  const name = String(from || '').trim();
  // Två avsändare ("SL, Trafikverket"): vi vet inte vems "vår" det är, så texten står kvar.
  if (!t || !name || /[,&]/.test(name)) return t;
  const gen = genitive(name);
  const enGen = /s$/i.test(name) ? `${name}'` : `${name}'s`;
  return t
    // Svenska
    .replace(word('vår|vårt|våra'), (m) => keepCase(m, gen))
    .replace(word('vi|oss'), (m) => keepCase(m, name))
    // Engelska: "we are" → "SL is", "we apologise" → "SL apologises"
    .replace(word('we are'), (m) => keepCase(m, `${name} is`))
    .replace(word('we have'), (m) => keepCase(m, `${name} has`))
    .replace(/(?<![a-zA-Z])(we)\s+(apologi[sz]e|recommend|ask|regret|advise|expect|hope|need|want|work|are working)(?![a-zA-Z])/gi,
      (_m, we, verb) => `${keepCase(we, name)} ${/^are working$/i.test(verb) ? 'is working' : `${verb}s`}`)
    .replace(word('our|ours'), (m) => keepCase(m, enGen))
    .replace(word('we|us'), (m) => keepCase(m, name));
}
