import type { TrainStats } from './trainStats.mjs';

export type TransportMode = 'all' | 'subway' | 'commuter' | 'tram' | 'bus' | 'train' | 'ferry';
export type RegionKey = 'all' | 'stockholm' | 'goteborg' | 'skane';
export type BoardDirection = 'departures' | 'arrivals';
export type RiderMood = 'on-time' | 'slightly-late' | 'delayed';
export type InfoTab = 'about' | 'privacy' | 'terms' | 'contact';

export type Departure = {
  id: string;
  line: string;
  trainNumber?: string;
  /** Trafikverket kör turen med buss eller taxi (TypeOfTraffic), fast den har tågets nummer. */
  replacementBus?: boolean;
  /** Turens id och startdatum hos Trafiklab, för hela resan (buss, T-bana, spårvagn, båt). */
  tripId?: string;
  tripDate?: string;
  /** Tåget borde ha gått men har inte gått enligt Trafikverket: står kvar. */
  pending?: boolean;
  operator: string;
  destination: string;
  scheduledTime: string;
  newTime?: string;
  estimatedTime: string;
  delayMinutes?: number;
  /** Minuter före tidtabell, när avgången eller ankomsten väntas gå tidigt. */
  earlyMinutes?: number;
  status: 'on-time' | 'delayed' | 'cancelled';
  /** Förväntad tid i svensk lokal tid, 'YYYY-MM-DDTHH:MM' (ny tid om försenad). */
  expectedAt?: string;
  /** Sätts i appen när en vald resa inte längre finns på tavlan. */
  gone?: boolean;
  /** false när källan saknar realtidsdata för avgången (bara tidtabell). */
  hasRealtime?: boolean;
  track?: string;
  /** Spåret innan det ändrades, i tio minuter efter bytet (sätts i appen). */
  previousTrack?: string;
  /** Fick nyss en senare tid och bytte plats på tavlan (sätts i appen en kort stund). */
  justLater?: boolean;
  /** Delhållplats i en sammanslagen tavla, t.ex. "Drottningtorget" under Göteborg C. */
  stopLabel?: string;
  deviation?: string;
  /** Anropsstyrd tur: måste beställas i förväg (bolagets text). */
  booking?: string;
  /** Prognosen är preliminär (Trafikverket EstimatedTimeIsPreliminary). */
  prelim?: boolean;
  /** Trängsel ombord just nu, för de län som skickar det (GTFS Realtime). */
  occupancy?: 'seats' | 'few' | 'full';
  viaStops?: string[];
  /** Hur sen just den här tågavgången brukar vara (lib/trainStats.mjs). */
  trainStats?: TrainStats;
  directionType?: BoardDirection;
  transportMode?: TransportMode | 'other';
};

export type StopOption = {
  id: string;
  name: string;
  shortName?: string;
  /** Ort i sökförslag, t.ex. "Karlstad". */
  place?: string;
  /** Trafikslag i sökförslag, t.ex. ["Tåg", "Buss"]. */
  modes?: string[];
};

export type Region = {
  key: RegionKey;
  label: string;
  stations: StopOption[];
  modes: { key: TransportMode; label: string }[];
};

/** En störning som gäller flera avgångar, visad en gång överst på tavlan. */
export type Disruption = {
  text: string;
  lines: string[];
  /** Vem som skrivit texten, t.ex. "SL" eller "Västtrafik". Texten visas som de skickar den. */
  from?: string;
};

export type BoardSource = 'trafiklab-realtime' | 'resrobot' | '';

/** Ett flyg från Swedavia (functions/api/trafik.js, action=flights). */
export type Flight = {
  id: string;
  flightId: string;
  airline?: string;
  airlineIata?: string;
  /** Destination vid avgångar, avreseort vid ankomster. */
  place?: string;
  /** IATA-koden för `place`, t.ex. "CPH". */
  placeIata?: string;
  /** Engelska namnet när det skiljer sig från det svenska. */
  placeEn?: string;
  via?: string[];
  viaIata?: string[];
  scheduledAt: string;
  scheduledTime: string;
  expectedAt: string;
  status: 'on-time' | 'delayed' | 'cancelled';
  delayMinutes?: number;
  newTime?: string;
  /** Har lyft eller landat. */
  done?: boolean;
  /** Omdirigerat till en annan flygplats (Swedavia DIV). */
  diverted?: boolean;
  statusText?: string;
  terminal?: string;
  gate?: string;
  gateText?: string;
  /** Swedavias engelska status- och gatetext. */
  statusTextEn?: string;
  gateTextEn?: string;
  /** Bagageband för ankomster. */
  belt?: string;
  /** Gaten före ett byte, i tio minuter (sätts i appen). */
  previousGate?: string;
  checkIn?: string;
  codeshare?: string[];
  remarks?: string[];
  domestic?: boolean;
  /** Flygplatsen säger att flyget går utanför Schengen (Avinor dom_int I). */
  nonSchengen?: boolean;
  /**
   * Liten flygplats utan öppen tavla (lib/hubFlights.mjs): varifrån tiden i orten kommer.
   * 'timetable' tidtabellen, 'estimated' räknad från navets tid, 'hub' okänd (scheduledAt är navets).
   */
  planned?: 'timetable' | 'estimated' | 'hub';
  /** Samma flyg på navet i andra änden av linjen, live. */
  hub?: { name: string; scheduledTime: string; time: string; delayMinutes?: number; done?: boolean; terminal?: string; gate?: string };
};

/** Kötid i en säkerhetskontroll (action=waittimes). */
export type SecurityQueue = {
  name: string;
  terminal?: string;
  minutes: number;
  fastTrack?: boolean;
  /** Kön går förbi sensorerna: väntan är minst `minutes`. */
  overflow?: boolean;
  at?: string;
};
