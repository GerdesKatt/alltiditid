/**
 * Var man söker förseningsersättning: bolagets egen sida när vi känner till den,
 * annars Hallå konsuments översikt. Adresserna är kontrollerade mot bolagens webbplatser
 * (november och 24 december 2026); en okänd operatör får aldrig en gissad länk.
 */
export type CompensationLink = { name: string; url: string };

const GENERAL = 'https://www.hallakonsument.se/varor-och-tjanster/resor/';

const KNOWN: { test: RegExp; name: string; url: string }[] = [
  { test: /mälartåg|mälardalstrafik/i, name: 'Mälartåg', url: 'https://malartag.se/en/customer-service/compensation-in-case-of-delay' },
  { test: /snälltåget/i, name: 'Snälltåget', url: 'https://www.snalltaget.se/en/delay' },
  { test: /öresundståg/i, name: 'Öresundståg', url: 'https://www.oresundstag.se/en/customer-support/compensation-incase-of-delays' },
  // Före SJ, Skånetrafiken och Västtrafik: bolaget på biljetten, inte det som kör eller länet.
  { test: /tåg i bergslagen/i, name: 'Tåg i Bergslagen', url: 'https://tagibergslagen.se/ersattning-vid-forsening/' },
  { test: /norrtåg/i, name: 'Norrtåg', url: 'https://norrtag.se/kundservice/reklamation/' },
  { test: /x-trafik|x-tåget/i, name: 'X-trafik', url: 'https://xtrafik.se/forseningsersattning' },
  { test: /östgötatrafiken|östgötapendeln/i, name: 'Östgötatrafiken', url: 'https://www.ostgotatrafiken.se/kontakt-och-hjalp/forseningsersattning' },
  { test: /västtrafik|västtåg/i, name: 'Västtrafik', url: 'https://www.vasttrafik.se/kundservice/forseningsersattning/' },
  { test: /skånetrafiken|pågatåg/i, name: 'Skånetrafiken', url: 'https://www.skanetrafiken.se/kundservice/forseningsersattning/' },
  // Bara tågen: Vys bussar har en egen väg.
  { test: /\bvy\s+tåg/i, name: 'Vy', url: 'https://www.vy.se/kundservice/reklamation-tag' },
  { test: /\bvr\b/i, name: 'VR', url: 'https://vrresa.se/kundservice/ansok-om-forseningsersattning' },
  { test: /\bul\b|upptåget|upplands lokaltrafik/i, name: 'UL', url: 'https://ul.se/en/customer-service/delay-compensation' },
  { test: /\bsl\b|pendeltåg|storstockholms lokaltrafik|tunnelbana|tvärbanan/i, name: 'SL', url: 'https://sl.se/kundservice/forseningsersattning' },
  { test: /\bsj\b/i, name: 'SJ', url: 'https://www.sj.se/om-sj/regler-och-villkor/rattigheter-vid-forsening' },
];

/** `who` är operatör eller produkt, t.ex. "SJ", "SJ Snabbtåg" eller "Mälardalstrafik AB". */
export function compensationLink(...who: (string | undefined)[]): CompensationLink {
  const text = who.filter(Boolean).join(' ');
  const hit = KNOWN.find((k) => k.test.test(text));
  return hit ? { name: hit.name, url: hit.url } : { name: '', url: GENERAL };
}

const FLIGHT_LATE = 'https://www.konsumentverket.se/varor-och-tjanster-process/forsenat-flyg/';
const FLIGHT_CANCELLED = 'https://www.konsumentverket.se/varor-och-tjanster-process/installt-flyg/';

/** Flygbolagens egna sidor för krav enligt EU 261, på IATA-kod. */
const AIRLINES: Record<string, CompensationLink> = {
  SK: { name: 'SAS', url: 'https://www.flysas.com/en/support-information/claims' },
  DY: { name: 'Norwegian', url: 'https://www.norwegian.com/se/bokning/praktisk-bokningsinformation/regler-och-villkor/dina-rattigheter-som-passagerare/eu-regulation-261-2004/' },
  FR: { name: 'Ryanair', url: 'https://eu261expenseclaim.ryanair.com/' },
};
AIRLINES.D8 = AIRLINES.DY;

/** Flygbolagets egen sida, annars Konsumentverkets steg för steg. `iata` kan också vara flightnumret. */
export function flightCompensationLink(iata: string | undefined, cancelled = false): CompensationLink {
  return AIRLINES[String(iata || '').slice(0, 2).toUpperCase()] || { name: '', url: flightHelpUrl(cancelled) };
}

/** Vart man går när flygbolaget säger nej (ARN, Konsument Europa), hos Konsumentverket. */
export function flightHelpUrl(cancelled = false): string {
  return cancelled ? FLIGHT_CANCELLED : FLIGHT_LATE;
}
