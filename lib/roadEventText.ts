/** En händelse från Trafikverket som en lugn mening, för Hämta och Min resa. */
export type RoadEvent = { id: string; kind: string; severity: number; road: string; place: string; lanes: number };

const EVENT_NAME: Record<string, [string, string]> = {
  accident: ['Olycka', 'Accident'],
  obstacle: ['Hinder', 'Obstruction'],
  roadwork: ['Vägarbete', 'Roadworks'],
  restriction: ['Begränsning', 'Restriction'],
  info: ['Trafikinformation', 'Traffic notice'],
  ferry: ['Färja', 'Ferry'],
};

/** "Olycka på väg 73, Handen. 1 körfält avstängt." Neutral text, ingen gissning om kö. */
export function eventText(ev: RoadEvent, lang: string) {
  const en = lang === 'en';
  const [sv, eng] = EVENT_NAME[ev.kind] || EVENT_NAME.info;
  const num = ev.road.replace(/^väg\s*/i, '').trim();
  const roadName = !num ? '' : /^E\s?\d/i.test(num) ? num.toUpperCase().replace(/\s/g, '') : `${en ? 'road' : 'väg'} ${num}`;
  const road = roadName ? `${en ? ' on' : ' på'} ${roadName}` : '';
  const place = ev.place ? `, ${ev.place.replace(/[.\s]+$/, '')}` : '';
  const lanes = ev.lanes > 0 ? (en ? ` ${ev.lanes} lane${ev.lanes > 1 ? 's' : ''} closed.` : ` ${ev.lanes} körfält avstängt.`) : '';
  return `${en ? eng : sv}${road}${place}.${lanes}`;
}
