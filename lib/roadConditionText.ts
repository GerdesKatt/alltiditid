/** Väglaget som en lugn mening, för Hämta och Min resa. */
export type RoadCondition = { id: string; code: number; text: string; warnings: string[]; causes: string[]; road: string; place: string };

const CODE_TEXT: Record<number, [string, string]> = {
  2: ['Besvärligt väglag', 'Difficult road conditions'],
  3: ['Mycket besvärligt väglag', 'Very difficult road conditions'],
  4: ['Is och snö på vägen', 'Ice and snow on the road'],
};

const WARNING_EN: Record<string, string> = {
  'risk för halka': 'risk of ice',
  halka: 'slippery',
  snörök: 'blowing snow',
  snödrev: 'snowdrift',
  'hård vind': 'strong wind',
  snöfall: 'snowfall',
};

/** "Is och snö på vägen, väg 73. Halka." Bara Trafikverkets egna ord, ingen gissning om körtid. */
export function conditionText(c: RoadCondition, lang: string) {
  const en = lang === 'en';
  const [sv, eng] = CODE_TEXT[c.code] || CODE_TEXT[2];
  const num = c.road.replace(/^väg\s*/i, '').trim();
  const road = !num ? '' : /^E\s?\d/i.test(num) ? `, ${num.toUpperCase().replace(/\s/g, '')}` : `, ${en ? 'road' : 'väg'} ${num}`;
  const warning = c.warnings.find((w) => !/^annat$/i.test(w));
  const said = warning ? (en ? WARNING_EN[warning.toLowerCase()] || '' : warning) : '';
  const tail = said ? ` ${said.charAt(0).toUpperCase()}${said.slice(1)}.` : '';
  return `${en ? eng : sv}${road}.${tail}`;
}
