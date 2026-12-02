// Förstår slarvig stavning i sökfälten ("skriver som en kråka"): bokstäver i fel ordning,
// saknade vokaler, a för å/ä, o för ö och förkortningar som "vgn" för vägen och "g" för gatan.
// "Hjämlsjvgn" → Hjälmsjövägen, "storg 12" → Storgatan 12, "sodermalmstrg" → Södermalmstorg.
//
// Geokodarna (Photon/OpenStreetMap, ResRobot) kräver nästan rätt stavning, så servern rättar
// först mot en egen lista med Sveriges gatunamn, orter och hållplatser (public/gatunamn/,
// byggd av scripts/build-streets.mjs) och söker sedan med det rätta namnet. Gratis: inga anrop.
//
// Rena funktioner, så att de går att testa utan filerna.

import { foldPlace } from './transferMatch.mjs';

// Förkortningar för gatuändelser, skrivna efter namnet ("Hjälmsjö v") eller ihop med det
// ("hjälmsjvgn"). Bara säkra: "v" ensamt är vägen, men ett ord som slutar på v är det inte.
const ALONE = {
  v: 'vägen', vg: 'vägen', vgn: 'vägen', vag: 'vägen', vagn: 'vägen', vagen: 'vägen',
  g: 'gatan', gt: 'gatan', gta: 'gatan', gtn: 'gatan', gat: 'gatan', gatn: 'gatan',
  tg: 'torget', trg: 'torget', torg: 'torget',
  gr: 'gränd', grd: 'gränd',
  pl: 'plan',
  st: 'stigen', stg: 'stigen',
  all: 'allén', alle: 'allén',
  bck: 'backen', bkn: 'backen',
};
// Ihopskrivna ändelser: ordet slutar så och är långt nog för att ha ett namn före.
const GLUED = [
  [/(?:vgn|vagn|vgen|vägn|vgén)$/, 'vägen'],
  [/(?:gtn|gatn|gtan)$/, 'gatan'],
  [/(?:trg|torgt)$/, 'torget'],
  [/(?:grnd|grnden)$/, 'gränd'],
  [/(?:bckn|backn)$/, 'backen'],
  [/(?:stgn|stign)$/, 'stigen'],
  [/(?:allen|alln)$/, 'allén'],
  // "Blåklintsv", "Kungsg", "eriksg": ett s före v eller g är nästan alltid en gatuändelse.
  [/(?<=\p{L}{3}s)v$/u, 'vägen'],
  [/(?<=\p{L}{3}s)g$/u, 'gatan'],
];

/**
 * Skriver ut förkortningarna: "storg 12" → "storgatan 12", "Hjälmsjö v." → "Hjälmsjövägen",
 * "hjämlsjvgn" → "hjämlsjvägen". Annat lämnas som det är.
 * @param {string} text
 */
export function expandAbbreviations(text) {
  const parts = String(text || '').replace(/\./g, ' ').split(/\s+/).filter(Boolean);
  const out = [];
  for (const raw of parts) {
    const w = raw.toLowerCase();
    const prev = out.length ? out[out.length - 1] : '';
    // "Hjälmsjö v": ändelsen hör ihop med ordet före (svenska gatunamn skrivs ihop).
    if (ALONE[w] && prev && /\p{L}{3,}$/u.test(prev)) {
      out[out.length - 1] = prev + ALONE[w];
      continue;
    }
    let done = raw;
    if (w.length >= 6) {
      for (const [re, full] of GLUED) {
        if (re.test(w)) {
          done = raw.slice(0, raw.length - (w.match(re) || [''])[0].length) + full;
          break;
        }
      }
    }
    out.push(done);
  }
  return out.join(' ');
}

/** "storg 12", "kungsg 4": gatunamn förkortat med g framför ett husnummer. */
function expandStreetG(text) {
  return String(text || '').replace(/(\p{L}{4,})(?:g|gt|gat)\.?(?=\s+\d)/giu, (m, name) => `${name}gatan`);
}

/** Jämförbar form utan mellanslag: "Hjälmsjövägen" → "hjalmsjovagen". */
export const joinFold = (s) => foldPlace(s).replace(/ /g, '');

/**
 * Konsonantskelett: utan vokaler (utom den första bokstaven) och dubbelbokstäver.
 * "hjalmsjovagen" → "hjlmsjvgn". Gör saknade och fel vokaler gratis.
 */
export function skeleton(folded) {
  const s = String(folded || '');
  if (!s) return '';
  return (s[0] + s.slice(1).replace(/[aeiouy]/g, '')).replace(/(.)\1+/g, '$1');
}

/** Vilken fil i public/gatunamn/ ett namn ligger i: de två första bokstäverna ("hj"). */
export function nameShard(name) {
  const k = joinFold(name).replace(/[^a-z]/g, '');
  return k.length >= 2 ? k.slice(0, 2) : '';
}

/** Filerna att leta i för ett skrivet ord: också med de två första bokstäverna bytta ("jhalm"). */
export function shardsFor(word) {
  const k = nameShard(word);
  if (!k) return [];
  const swapped = k[1] + k[0];
  return swapped !== k ? [k, swapped] : [k];
}

/** Om vokalen efter första bokstaven fattas ("hgrstn", "gtgatan"): filerna med en vokal där. */
export function vowelShardsFor(word) {
  const k = nameShard(word);
  if (!k || /[aeiouy]/.test(k[1]) || /[aeiouy]/.test(k[0])) return [];
  return ['a', 'e', 'i', 'o', 'u', 'y'].map((v) => k[0] + v);
}

// Återanvända rader, så att tusentals jämförelser per sökning inte skapar nya listor.
let rowA = new Int32Array(64);
let rowB = new Int32Array(64);
let rowC = new Int32Array(64);

/** Damerau-Levenshtein (två bokstäver i fel ordning = ett fel), avbruten över max. */
export function typoDistance(a, b, max) {
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  if (m + 1 > rowA.length) {
    rowA = new Int32Array(m + 1);
    rowB = new Int32Array(m + 1);
    rowC = new Int32Array(m + 1);
  }
  let prev2 = rowA;
  let prev = rowB;
  let cur = rowC;
  for (let j = 0; j <= m; j += 1) prev[j] = j;
  for (let i = 1; i <= n; i += 1) {
    cur[0] = i;
    let rowMin = i;
    const ai = a.charCodeAt(i - 1);
    const ai1 = i > 1 ? a.charCodeAt(i - 2) : -1;
    for (let j = 1; j <= m; j += 1) {
      const bj = b.charCodeAt(j - 1);
      let v = prev[j - 1] + (ai === bj ? 0 : 1);
      if (prev[j] + 1 < v) v = prev[j] + 1;
      if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
      if (i > 1 && j > 1 && ai === b.charCodeAt(j - 2) && ai1 === bj && prev2[j - 2] + 1 < v) v = prev2[j - 2] + 1;
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const t = prev2;
    prev2 = prev;
    prev = cur;
    cur = t;
  }
  return prev[m];
}

/** Bokstäver i det skrivna som namnet saknar (bokstäver i fel ordning finns kvar, fel bokstäver inte). */
function missingLetters(q, f) {
  const count = new Map();
  for (const ch of f) count.set(ch, (count.get(ch) || 0) + 1);
  let miss = 0;
  for (const ch of q) {
    const c = count.get(ch) || 0;
    if (c > 0) count.set(ch, c - 1);
    else miss += 1;
  }
  return miss;
}

/** Hur många fel ett ord får ha, efter längd utan mellanslag. */
const allowedFor = (len) => (len >= 13 ? 3 : len >= 8 ? 2 : len >= 4 ? 1 : 0);

/**
 * En fil ur public/gatunamn/ förberedd för sökning (sparas per fil i minnet).
 * @param {string[]} names
 */
export function prepareNames(names) {
  return (Array.isArray(names) ? names : []).map((name) => {
    const f = joinFold(name);
    return { name, f, sk: skeleton(f) };
  });
}

/**
 * Hur långt det skrivna ordet ligger från ett namn, lägre är bättre, Infinity om det inte passar.
 * Bokstavsfel räknas på hela ordet; saknade eller fel vokaler räknas på skelettet.
 * Början av ett namn går också ("hjalmsjo" → Hjälmsjövägen), men lite sämre.
 */
function cost(q, qsk, entry) {
  const { f, sk } = entry;
  if (f === q) return 0;
  const max = allowedFor(q.length);
  if (max === 0) return Infinity;
  let best = Infinity;
  const d = typoDistance(q, f, max);
  if (d <= max) best = d;
  // Vokalerna struntar vi i, men skelettet måste vara långt nog för att inte gissa vilt.
  if (qsk.length >= 5) {
    const skMax = qsk.length >= 9 ? 2 : 1;
    const ds = typoDistance(qsk, sk, skMax);
    if (ds <= skMax) best = Math.min(best, ds + 0.5);
  }
  // Början av namnet: man har inte skrivit klart ("hjamlsjo").
  if (best > 0 && q.length >= 5 && f.length > q.length) {
    const dp = typoDistance(q, f.slice(0, q.length), Math.min(max, 2));
    if (dp <= Math.min(max, 2)) best = Math.min(best, dp + 0.6);
  }
  return best;
}

/**
 * Namnen i listan som det skrivna ordet troligen betyder, bäst först (högst limit).
 * Ett exakt namn (utan prickar) ger bara det. Tomt om inget ligger nära.
 * @param {string} word ett ord eller gatunamn, t.ex. "hjämlsjvgn"
 * @param {{ name: string, f: string, sk: string }[]} prepared från prepareNames
 * @returns {{ name: string, cost: number, miss?: number }[]}
 */
export function correctName(word, prepared, limit = 3) {
  const q = joinFold(expandAbbreviations(word));
  if (q.length < 4 || /\d/.test(q)) return [];
  const qsk = skeleton(q);
  const hits = [];
  for (const e of prepared || []) {
    if (Math.abs(e.f.length - q.length) > 4 && !(e.f.length > q.length)) continue;
    const c = cost(q, qsk, e);
    if (c === 0) return [{ name: e.name, cost: 0, miss: 0 }];
    if (c < Infinity) hits.push({ name: e.name, cost: c, len: e.f.length, miss: missingLetters(q, e.f) });
  }
  // Lika många fel: den som har alla bokstäverna man skrev vinner (Hjälmsjö före Hjällsjö
  // för "hjämlsj", Slussen före Slupen för "slusen"), sedan den med närmast längd.
  hits.sort((a, b) => a.cost - b.cost || a.miss - b.miss || Math.abs(a.len - q.length) - Math.abs(b.len - q.length) || a.name.localeCompare(b.name, 'sv'));
  const seen = new Set();
  const out = [];
  for (const h of hits) {
    const k = joinFold(h.name);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ name: h.name, cost: h.cost, miss: h.miss });
    if (out.length === limit) break;
  }
  return out;
}

/**
 * Vilket ord i sökningen som ska rättas och hur resten ser ut. Gatuadresser ("hjämlsjvgn 4
 * älvsjö") rättar gatan; annars det längsta ordet utan siffror. Förkortningar skrivs ut först.
 * @param {string} query
 * @returns {{ word: string, rebuild: (name: string) => string } | null}
 */
export function correctionTarget(query) {
  const text = expandStreetG(expandAbbreviations(query));
  const words = text.split(/\s+/).filter(Boolean);
  let idx = -1;
  for (let i = 0; i < words.length; i += 1) {
    if (/\d/.test(words[i]) || joinFold(words[i]).length < 4) continue;
    // Gatunamnet står först i en adress; annars det längsta ordet.
    if (idx < 0 || (idx !== 0 && words[i].length > words[idx].length)) idx = i;
    if (i === 0 && words.length > 1 && /\d/.test(words[1])) break;
  }
  if (idx < 0) return null;
  return {
    word: words[idx],
    rebuild: (name) => words.map((w, i) => (i === idx ? name : w)).join(' '),
  };
}

/**
 * Hela sökningen med det rättade namnet: "hjämlsjvgn 4" → "Hjälmsjövägen 4".
 * Förkortningar skrivs ut även när inget behöver rättas ("storg 12" → "storgatan 12").
 * @param {string} query
 * @param {(word: string) => { name: string, cost: number }[]} lookup rättningar för ett ord
 * @returns {{ text: string, from: string, to: string, cost: number, unclear?: boolean } | null} null om inget ändrades
 */
export function correctQuery(query, lookup) {
  const expanded = expandStreetG(expandAbbreviations(query));
  // Isärskrivet gatunamn ("hjalmsjo vagen 4"): orden före numret ihop som ett namn.
  const parts = expanded.split(/\s+/).filter(Boolean);
  let run = 0;
  while (run < parts.length && run < 3 && !/\d/.test(parts[run])) run += 1;
  if (run >= 2) {
    const [whole] = lookup(parts.slice(0, run).join('')) || [];
    if (whole && whole.cost <= 1) {
      const text = [whole.name, ...parts.slice(run)].join(' ');
      if (foldPlace(text) !== foldPlace(query)) return { text, from: parts.slice(0, run).join(' '), to: whole.name, cost: whole.cost };
      return null;
    }
  }
  const target = correctionTarget(query);
  if (!target) return expanded !== String(query || '').trim() ? { text: expanded, from: '', to: '', cost: 0 } : null;
  const [best, second] = lookup(target.word) || [];
  if (!best) return expanded.toLowerCase() !== String(query || '').trim().toLowerCase() ? { text: expanded, from: '', to: '', cost: 0 } : null;
  const text = target.rebuild(best.name);
  if (foldPlace(text) === foldPlace(query)) return null;
  // Två namn passar lika bra ("gtgatan": Getgatan eller Götgatan): visa, men fråga.
  const unclear = Boolean(second && best.cost > 0 && second.cost === best.cost && (second.miss ?? 0) === (best.miss ?? 0));
  return { text, from: target.word, to: best.name, cost: best.cost, ...(unclear ? { unclear } : {}) };
}

// Norska och danska former som svenska stationsnamn skriver annorlunda: "Sundbyberg sentrum",
// "Oslo sentralstasjon", "Lund stasjon". Hela ord byts, så att namn som Sentvägen står kvar.
const NORDIC = {
  sentrum: 'centrum',
  senter: 'centrum',
  centret: 'centrum',
  sentral: 'central',
  sentralen: 'centralen',
  sentralstasjon: 'centralstation',
  stasjon: 'station',
  stasjonen: 'stationen',
  banegård: 'station',
  banegard: 'station',
};

/**
 * Skriver norska och danska ord som de svenska: "sundbyberg sentrum" → "sundbyberg centrum".
 * Ger samma text tillbaka när inget ord byttes.
 * @param {string} text
 */
export function swedishForms(text) {
  return String(text || '').replace(/\p{L}+/gu, (w) => {
    const sv = NORDIC[w.toLocaleLowerCase('sv-SE')];
    if (!sv) return w;
    return w[0] === w[0].toLocaleUpperCase('sv-SE') ? sv[0].toLocaleUpperCase('sv-SE') + sv.slice(1) : sv;
  });
}

/**
 * Sätter tillbaka å, ä och ö i ortnamn som skrevs utan dem: "malmo" → "Malmö", "goteborg
 * station" → "Göteborg station". Trafiklab hittar annars Malmön färjeläge före Malmö.
 * Ett ord byts bara när namnlistan har exakt en form med prickar som blir ordet när prickarna
 * tas bort, och ingen form utan prickar ("Solna" står kvar även om det fanns ett "Sölna").
 * Ger samma text tillbaka när sökordet redan har å, ä, ö eller ø, eller inget ord byttes.
 * @param {string} text
 * @param {(word: string) => string[]} namesFor  namn i listan med samma bokstäver utan prickar
 */
export function restoreDiacritics(text, namesFor) {
  const t = String(text || '');
  if (/[åäöøæ]/i.test(t)) return t;
  return t.replace(/\p{L}{4,}/gu, (w) => {
    if (!/[ao]/i.test(w)) return w;
    const key = joinFold(w);
    const same = (namesFor(w) || []).filter((n) => joinFold(n) === key);
    if (same.some((n) => !/[åäö]/i.test(n))) return w;
    const forms = Array.from(new Set(same.map((n) => n.toLocaleLowerCase('sv-SE'))));
    if (forms.length !== 1) return w;
    return same[0];
  });
}
