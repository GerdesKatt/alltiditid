/**
 * Förseningsersättning för tåg: vilken regel gäller, och hur stor del av biljetten man kan få tillbaka.
 *
 * Två regelverk, och tågets hela sträcka (första till sista station) avgör vilket, inte resenärens del
 * (Konsumentverket, "Delayed and cancelled trains", granskad 5 okt 2026):
 * - Under 150 km: lag (2015:953) 15 §. Lagen säger "mer än" 20, 40 och 60 min, men bolagen (SL, UL, Mälartåg)
 *   betalar från 20 min: 50 %, från 40 min 75 %, från 60 min 100 %. Vi följer bolagen, så att ingen avstår i onödan.
 * - 150 km eller mer: EU-förordning 2021/782 art. 19. 60–119 min ger 25 %, 120 min eller mer 50 %.
 * Rena funktioner, så att de går att testa utan nät (test/compensationrule.test.mjs).
 */

/** Gränsen mellan lagen om kollektivtrafikresenärers rättigheter och EU-förordningen. */
export const SHORT_ROUTE_KM = 150;

/**
 * Bolag som enligt sina egna villkor ger 20-minutersregeln på alla sträckor, också över 150 km.
 * Öresundståg: oresundstag.se. Västtåg: alla Västtrafiks biljetter, vasttrafik.se (båda lästa 30 nov 2026).
 * Bolag får vara generösare än EU-förordningen, aldrig snålare.
 */
const ALWAYS_SHORT_RULE = /öresundståg|västtåg|västtrafik/i;

/** Trafik som alltid går längre än 150 km, när stationernas läge saknas. */
const LONG_PRODUCT = /snabbtåg|high.?speed|nattåg|night train|euronight|snälltåget|flixtrain|x\s?2000/i;

const EARTH_KM = 6371;

function km(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

const hasPoint = (s) => s && Number.isFinite(s.lat) && Number.isFinite(s.lon);

/**
 * Tågets sträcka i km, längs stationerna i ordning (fågelvägen mellan varje par).
 * Spåret är något längre än så, så ett tåg nära 150 km räknas hellre som kort.
 * null när första eller sista stationen saknar läge.
 * @param {{ lat?: number, lon?: number }[]} stops
 */
export function routeKm(stops) {
  const list = Array.isArray(stops) ? stops : [];
  if (list.length < 2 || !hasPoint(list[0]) || !hasPoint(list[list.length - 1])) return null;
  const points = list.filter(hasPoint);
  let sum = 0;
  for (let i = 1; i < points.length; i += 1) sum += km(points[i - 1], points[i]);
  return Math.round(sum);
}

/**
 * Lång sträcka (EU-förordningen) eller kort (svensk lag).
 * Sträckan avgör när den är känd, annars produkten ("SJ Snabbtåg"). Okänt räknas som kort.
 * Procenten gäller priset man betalat. Periodkort ger ett mindre belopp per resa (SL 6–12 kr,
 * VR 105–230 kr), och bolaget kan säga nej vid force majeure (EU art. 19.10, lag 2015:953 15 a §).
 * @param {{ km?: number | null, product?: string, operator?: string }} train
 */
export function isLongRoute({ km: distance, product, operator } = {}) {
  if (ALWAYS_SHORT_RULE.test(`${product || ''} ${operator || ''}`)) return false;
  if (Number.isFinite(distance)) return distance >= SHORT_ROUTE_KM;
  return LONG_PRODUCT.test(String(product || ''));
}

/** Minsta försening som kan ge ersättning: 20 min på korta sträckor, 60 på långa. */
export function compensationThreshold(long) {
  return long ? 60 : 20;
}

/**
 * Hur många procent av biljettpriset en försening vid ankomst kan ge tillbaka. 0 = ingen ersättning.
 * @param {number} delay minuter sent till målet
 * @param {boolean} long true för 150 km eller mer
 */
export function compensationShare(delay, long) {
  const d = Number(delay) || 0;
  if (long) {
    if (d >= 120) return 50;
    if (d >= 60) return 25;
    return 0;
  }
  if (d >= 60) return 100;
  if (d >= 40) return 75;
  if (d >= 20) return 50;
  return 0;
}
