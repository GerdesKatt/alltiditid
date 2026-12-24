'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import AboutSection from './AboutSection';
import DepartureBoard from './DepartureBoard';
import Header from './Header';
import ConsentBanner from './ConsentBanner';
import InfoFooter from './InfoFooter';
import KeyboardShortcuts from './KeyboardShortcuts';
import { useWakeLock } from '../lib/wakeLock';
import {
  ANALYTICS_ENABLED,
  clearConsent,
  loadAnalytics,
  readConsent,
  revokeAnalytics,
  storeConsent,
} from '../lib/analytics';
import { loadMyTrain, myTrainFor, storeMyTrain, type MyTrain } from '../lib/myTrain';
import { ClaimList } from './ClaimBox';
import YearPass from './YearPass';
import { flightClaimId, plannedClaimId, trainClaimId } from './TripClaim';
import { loadMyFlight, MY_FLIGHT_EVENT, storeMyFlight, type MyFlight } from '../lib/myFlight';
import SheetBackdrop from './SheetBackdrop';
import { colors, textInput } from './styles';
import ModeTabs, { type AppTab, type MenuKey } from './ModeTabs';
import { withTransition } from '../lib/motion';
import { loadModeFor, MODE_CHOICES, modeMatches, storeModeFor } from '../lib/modeMemory';
import { loadLastBoard, saveLastBoard } from '../lib/lastBoard';
import { fuzzyStops } from '../lib/fuzzyStops.mjs';
import { goesToStop, pickNextDeparture } from '../lib/nextPick.mjs';
import { habitFor, recordOpen } from '../lib/habits';
import { useWalk } from '../lib/useWalk';
import Home from './Home';
import AskStart from './AskStart';
import { homeStops, markBoardShown, recordVisit, forgetStop, forgetAllVisits } from '../lib/visits';
import { platformMinutes, walkVerdict } from '../lib/walk.mjs';
import { track, isStandalone } from '../lib/track';
import { alternativeFor } from '../lib/alternative.mjs';
import { markTrackChanges } from '../lib/trackChanges.mjs';
import { matchConnection } from '../lib/transferMatch.mjs';
import { groupKey, isAlarmDelay, parseLocal, pendingEarlierFor } from '../lib/lineFormat';
import JourneyPlan from './JourneyPlan';
import { listKey } from '../lib/listKeys';
import { pickupLink } from '../lib/arrivalMessage.mjs';
import { stationKey } from '../lib/carInstead.mjs';
import PlaceSuggest, { type ChosenPlace } from './PlaceSuggest';
import PlannedTripCard from './PlannedTripCard';
import { isNear, loadPlannedTrip, storePlannedTrip, type PlannedTrip } from '../lib/plannedTrip';
import { loadStopIndex, stopPageFor, type StopIndex } from '../lib/stopIndex';
import SearchPanel from './SearchPanel';
import StopAbout from './StopAbout';
import type { StopPage } from '../lib/stops';
import { groupedStop, mergeStops, sameStation } from '../lib/stationGroups.mjs';
import { sourceLabel } from '../lib/source.mjs';
import { REGIONS } from '../lib/regions';
import { loadLinkedState, loadSavedState, regionForStop, saveState } from '../lib/savedStop';
import { loadFavorites, MAX_FAVORITES, storeFavorites, toggleFavorite } from '../lib/favorites';
import FavoritesBar from './FavoritesBar';
import MyTripCard from './MyTripCard';
import { forgetRecent, loadRecentStops, rememberStop } from '../lib/recentStops';
import { autoNextFrom, loadMyTrip, nextForTrip, storeMyTrip, tripFrom, type MyTrip } from '../lib/myTrip';
import { boardUrl, takePrefetch } from '../lib/prefetch';
import type { BoardView } from './DepartureBoard';

// Det som inte behövs för första tavlan hämtas först när det öppnas:
// flyg, tågets hela resa, stationsarket, ombordpanelen och Mitt tåg.
// Platshållaren är hög som en skärm, så att texten under inte hoppar när flygtavlan laddats (layoutskift).
const FlightView = dynamic(() => import('./FlightView'), { ssr: false, loading: () => <div aria-hidden="true" style={{ minHeight: '100svh' }} /> });
const TrainSheet = dynamic(() => import('./TrainSheet'), { ssr: false });
const StationSheet = dynamic(() => import('./StationSheet'), { ssr: false });
const OnBoardPanel = dynamic(() => import('./OnBoardPanel'), { ssr: false });
const MyTrainCard = dynamic(() => import('./MyTrainCard'), { ssr: false });
const MyFlightCard = dynamic(() => import('./MyFlightCard'), { ssr: false });

/** Lista eller per linje, sparat i webbläsaren. */
const VIEW_KEY = 'alltiditid:vy';
/** Samma brytpunkt som .layout i globals.css. */
const WIDE_QUERY = '(min-width: 1100px)';
import { buildShareMessage } from '../lib/shareMessage';
import { boardShareUrl, departureShareText, shareLink } from '../lib/share';
import { lineLabel, useLang } from '../lib/i18n';
import FeedbackBox from './FeedbackBox';
import InstallApp from './InstallApp';
import { airportByIata } from '../lib/flights.mjs';
import type {
  BoardDirection,
  BoardSource,
  Departure,
  InfoTab,
  RegionKey,
  RiderMood,
  StopOption,
  TransportMode,
  Disruption,
} from '../lib/types';

/** Hur ofta tavlan hämtas på nytt (ms). */
const REFRESH_INTERVAL_MS = 30_000;
/** Hur ofta klockan i appen tickar, så att avgångna rader försvinner mellan hämtningarna (ms). */
const CLOCK_TICK_MS = 15_000;
/** Avgångar vars förväntade tid passerats med mer än så här döljs (ms). */
const DEPARTED_GRACE_MS = 60_000;

/** Små etiketter i gemener över delarna i Min resa: Sparad, Ny resa. */
const sectionLabel: React.CSSProperties = {
  margin: '0 0 8px',
  fontFamily: 'var(--font-display)',
  fontStretch: 'var(--stretch-wide)',
  fontSize: 'var(--fs-1)',
  fontWeight: 700,
  letterSpacing: '0.01em',
  color: colors.textDim,
};


let firstBoardMarked = false;

/**
 * B1: mät "tid till första avgång" en gång per sidvisning. Värdet ligger alltid i
 * performance (syns i webbläsarens utvecklarverktyg) och skickas till Google Analytics
 * som händelsen forsta_avgang bara om besökaren har godkänt statistik.
 */
function markFirstBoard(rows: number) {
  if (firstBoardMarked || typeof window === 'undefined' || rows === 0) return;
  firstBoardMarked = true;
  requestAnimationFrame(() => {
    try {
      performance.mark('alltiditid:forsta-avgang');
      const ms = Math.round(performance.now());
      track('forsta_avgang', ms);
      if (ANALYTICS_ENABLED && readConsent() === 'granted' && window.gtag) {
        window.gtag('event', 'forsta_avgang', { value: ms });
      }
    } catch {
      // Mätningen får aldrig störa tavlan.
    }
  });
}

type AppProps = {
  /** Hållplatssidor (/gullmarsplan) startar på sin hållplats i stället för den senaste. */
  initialStop?: StopOption;
  /** Hållplatssidan som sidan gäller (/gullmarsplan). */
  page?: StopPage;
  /** Text om sidans hållplats under tavlan, renderad på servern för sökmotorerna. */
  intro?: React.ReactNode;
  /** Flygplatssidor (/flyg/arlanda) startar på Flyg med sin flygplats (IATA-kod). */
  initialAirport?: string;
};

/** Trafikslagen som kan väljas på tavlan, i den ordning de visas. */
const BOARD_MODES = MODE_CHOICES;

export default function App({ initialStop, page, intro, initialAirport }: AppProps) {
  const { lang, t } = useLang();
  const [region, setRegion] = useState<RegionKey>('all');
  const [selectedStop, setSelectedStopRaw] = useState<StopOption>(initialStop || REGIONS[0].stations[0]);
  // Ingen hållplats är vald vid första besöket: Stockholm C ska inte se förvald ut.
  // Tavlan hämtas och visas först när man valt en (eller har en sparad).
  const [hasStop, setHasStop] = useState(Boolean(initialStop));
  function setSelectedStop(stop: StopOption) {
    setHasStop(true);
    setSelectedStopRaw(stop);
  }
  const [direction, setDirection] = useState<BoardDirection>('departures');
  // Hållplatserna nära dig (från Hem), så att kortet överst kan säga hur långt det är till hållplatsen.
  const [nearbyStops, setNearbyStops] = useState<{ id: string; name: string; distance: number }[] | null>(null);
  const distanceTo = (id: string, name: string): number | null => {
    if (!nearbyStops) return null;
    const ids = id.split(',');
    const hit = nearbyStops.find((n) => n.id.split(',').some((x) => ids.includes(x)) || n.name === name);
    return hit && Number.isFinite(hit.distance) ? hit.distance : null;
  };
  const [mode, setModeRaw] = useState<TransportMode>('all');
  // Trafikslaget minns per hållplats: den som tar T-banan från Slussen slipper välja om.
  const selectedStopIdRef = React.useRef('');
  function setMode(next: TransportMode) {
    withTransition(() => setModeRaw(next));
    if (selectedStopIdRef.current) storeModeFor(selectedStopIdRef.current, next);
  }
  const [stationQuery, setStationQuery] = useState('');
  const [suggestions, setSuggestions] = useState<StopOption[]>([]);
  const [searchingStops, setSearchingStops] = useState(false);

  const [filterText, setFilterText] = useState('');
  const [departures, setDepartures] = useState<Departure[]>([]);
  // Spåren från förra hämtningen, så att ett spårbyte syns på raden och i kortet (del 2, idé 3).
  // Minnet gäller en tavla i taget: samma tåg har olika spår på olika stationer.
  const trackMemory = React.useRef({ url: '', map: new Map<string, { track: string; from?: string; at?: number; exp?: string; laterAt?: number }>() });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Ökar när någon trycker på Försök igen, så att tavlan hämtas på nytt direkt.
  const [retryTick, setRetryTick] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [source, setSource] = useState<BoardSource>('');
  // Servern har sett att också tidtabellen är tom: sista avgången har gått (landsbygden dagtid).
  const [timetableEmpty, setTimetableEmpty] = useState(false);
  const [disruptions, setDisruptions] = useState<Disruption[]>([]);
  /** Hållplatsens läge enligt tavlans svar (saknas när tavlan är tom). */
  const [stopCoords, setStopCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [activeInfoTab, setActiveInfoTab] = useState<InfoTab | null>(null);

  const [onBoardTrip, setOnBoardTrip] = useState<Departure | null>(null);
  // Hållplatslistan (för stationsbladet och adresser som /slussen-t-bana), hämtas i efterhand.
  const [stopIndex, setStopIndex] = useState<StopIndex | null>(null);
  const [stationOpen, setStationOpen] = useState(false);
  // Tåget vars hela resa visas (från tavlan eller en sökning på tågnummer).
  const [trainNumber, setTrainNumber] = useState<string | null>(null);
  const [myTrain, setMyTrain] = useState<MyTrain | null>(null);
  useEffect(() => {
    setMyTrain(loadMyTrain());
  }, []);
  // Mitt flyg sparas från fliken Flyg; händelsen håller Min resa i takt.
  const [myFlight, setMyFlight] = useState<MyFlight | null>(null);
  useEffect(() => {
    const sync = () => setMyFlight(loadMyFlight());
    sync();
    window.addEventListener(MY_FLIGHT_EVENT, sync);
    return () => window.removeEventListener(MY_FLIGHT_EVENT, sync);
  }, []);
  // Kollektivtrafik eller flyg, och flygplatsen som sökningen pekade på.
  // Appen startar på Min resa med frågan Vart ska du? (Nils 2026-12-08; förut Avgångar, 28 nov).
  // Senaste fliken sparas inte. Flygplatssidorna öppnar Flyg, hållplatslänkar tavlan.
  const [tab, setTab] = useState<AppTab>(initialAirport ? 'flyg' : initialStop ? 'trafik' : 'resa');
  // Genvägar på hemskärmen (manifestets shortcuts, Vägen till 10, idé 16): /?flik=resa eller /?flik=flyg.
  useEffect(() => {
    const flik = new URLSearchParams(window.location.search).get('flik');
    if (flik === 'resa' || flik === 'flyg') {
      setTab(flik);
      track('funktion', 0, `genvag_${flik}`);
    }
    // Från sidan om ett tåg (/tag/535): tågets resa i realtid.
    const tag = new URLSearchParams(window.location.search).get('tag') || '';
    if (/^\d{1,6}$/.test(tag)) setTrainNumber(tag);
  }, []);
  // Hur stor del av besöken som öppnar Flyg (planen: flytta Flyg ur menyn om under 5 %).
  // Räknas en gång per sidvisning, oavsett om man kom dit via menyn eller sök.
  useEffect(() => {
    if (tab === 'flyg') track('flygflik');
  }, [tab]);
  // Tågets resa öppnad från kortet för att välja byte.
  // En turs hela resa (buss, T-bana, spårvagn, båt).
  const [tripRef, setTripRef] = useState<{ id: string; date: string } | null>(null);
  const [pickByte, setPickByte] = useState(false);
  useEffect(() => {
    if (!trainNumber) setPickByte(false);
  }, [trainNumber]);
  const [flightAirport, setFlightAirport] = useState<string | undefined>(initialAirport);
  function changeTab(next: AppTab) {
    withTransition(() => {
      setTab(next);
      setStationOpen(false);
    });
  }
  const [riderStatus, setRiderStatus] = useState<RiderMood>('on-time');
  const [riderNote, setRiderNote] = useState('');
  const [copiedMsg, setCopiedMsg] = useState(false);

  // Senaste hållplats (eller hållplatsen i adressen) läses in innan tavlan hämtas första gången,
  // så att standardhållplatsen inte hinner visas och hämtas i onödan.
  // Statistik (Google Analytics) laddas bara efter samtycke, och bara om ett mätnings-id finns.
  const [consentAsked, setConsentAsked] = useState(false);
  // Varifrån besöket kom (reddit, google, direkt), en gång per sidvisning och aldrig hela adressen.
  useEffect(() => {
    try {
      const label = sourceLabel(document.referrer, window.location.search, window.location.hostname);
      if (label) track('kalla', 0, label);
    } catch {
      // Mätningen får aldrig störa appen.
    }
  }, []);
  useEffect(() => {
    if (!ANALYTICS_ENABLED) {
      // Google Analytics är avstängt: städa bort kakor och samtycke från tidigare besök.
      if (readConsent() !== null) {
        revokeAnalytics();
        clearConsent();
      }
      return;
    }
    const choice = readConsent();
    if (choice === 'granted') loadAnalytics();
    setConsentAsked(choice === null);
  }, []);

  function acceptAnalytics() {
    storeConsent('granted');
    loadAnalytics();
    setConsentAsked(false);
  }

  function declineAnalytics() {
    storeConsent('denied');
    setConsentAsked(false);
  }

  /** Från integritetstexten: glöm valet och fråga igen. */
  function changeAnalyticsChoice() {
    const wasGranted = readConsent() === 'granted';
    clearConsent();
    if (wasGranted) revokeAnalytics();
    setConsentAsked(true);
  }

  useEffect(() => {
    if (!hasStop) return;
    selectedStopIdRef.current = selectedStop.id;
    setModeRaw(loadModeFor(selectedStop.id));
  }, [hasStop, selectedStop.id]);

  const walk = useWalk(hasStop ? selectedStop.id : '');
  const [restored, setRestored] = useState(false);
  // Hem eller en hållplats tavla. Hem är startplatsen; Nu och ordmärket leder alltid dit.
  const [screen, setScreen] = useState<'home' | 'board'>(initialStop ? 'board' : 'home');
  // Startskärmen "Vart ska du?" (Nils 8 dec 2026): frågan först, Avgångar en rad under och i menyn.
  const [asking, setAsking] = useState(!initialStop && !initialAirport);
  const [offline, setOffline] = useState(false);
  const [view, setView] = useState<BoardView>('list');
  // Har man själv valt lista eller per linje gäller det. Annars visas stora stationer per linje
  // och riktning, så att man hittar sin riktning bland många avgångar.
  const [viewChosen, setViewChosen] = useState(false);
  // Bred skärm: inställningar till vänster och tavlan till höger, alltid öppna.
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.(WIDE_QUERY);
    if (!query) return;
    const update = () => setWide(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  // Skyltläge (?skylt=1): bara Nästa-kortet och tavlan i stor text, för en skärm på väggen.
  // Skärmen hålls tänd och sidhuvud, flikar och sidfot är borta (Vägen till 10 del 2, idé 6).
  const [skylt, setSkylt] = useState(false);
  useEffect(() => {
    const on = new URLSearchParams(window.location.search).get('skylt') === '1';
    setSkylt(on);
    if (on) document.documentElement.setAttribute('data-skylt', '');
    return () => document.documentElement.removeAttribute('data-skylt');
  }, []);
  useWakeLock(skylt);
  const [favorites, setFavorites] = useState<StopOption[]>([]);
  const [myTrip, setMyTrip] = useState<MyTrip | null>(null);
  // En planerad resa från reseplaneraren (t.ex. i morgon), sparad som Min resa.
  const [planned, setPlanned] = useState<PlannedTrip | null>(null);
  const [recentStops, setRecentStops] = useState<StopOption[]>([]);
  // Resans egna avgångar när tavlan visar en annan hållplats.
  const [tripDepartures, setTripDepartures] = useState<Departure[]>([]);
  const [tripLoading, setTripLoading] = useState(false);
  // Inställningarna (region, snabbval, sök, filter) är öppna vid första besöket och
  // fälls ihop när det finns en sparad hållplats, så att tavlan kommer först.
  // Sökpanelen öppnas när man trycker på sök; Hem har ett eget sökfält.
  // Den sparade avgång som en planerad resa just ersatte, så att bytet kan ångras.
  const [replaced, setReplaced] = useState<{ trip: MyTrip; planned: PlannedTrip | null } | null>(null);
  const [controlsOpen, setControlsOpen] = useState(false);
  useEffect(() => {
    setFavorites(loadFavorites());
    setMyTrip(loadMyTrip());
    setPlanned(loadPlannedTrip());
    setRecentStops(loadRecentStops());
    try {
      const savedView = window.localStorage.getItem(VIEW_KEY);
      if (savedView === 'lines') setView('lines');
      if (savedView === 'lines' || savedView === 'list') setViewChosen(true);
    } catch {
      // Ingen lagring: listvyn gäller.
    }
    // Service worker: appen startar från hemskärmen och visar senaste tavlan utan nät.
    if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Utan service worker fungerar sidan som vanligt.
      });
    }
    const saved = loadSavedState(initialStop);
    const linked = loadLinkedState();
    // Återkommande besökare: bara om en hållplats redan var sparad (ingen ny lagring för mätningen).
    track('aterkommande', 0, saved ? 'ja' : 'nej');
    // Varje öppning, och om den skedde från hemskärmen (installerad app) eller i webbläsaren.
    track('oppning', 0, isStandalone() ? 'app' : 'webb');
    // Sidan öppnas på Hem (utom hållplatssidor, som öppnar sin tavla). En delad länk
    // (/?h=…&n=…) öppnar däremot den delade tavlan, med den riktning länken anger.
    if (saved) {
      setRegion(saved.region);
      setSelectedStop(saved.stop);
      // Ankomster är ett sällanval (hämta någon): sidan öppnas annars alltid med avgångar.
      setControlsOpen(false);
    }
    if (linked) {
      setDirection(linked.direction);
      setScreen('board');
    }
    setRestored(true);
  }, []);

  // Väljer man en hållplats (sök, favorit, byte, tåg) visas dess tavla.
  const lastStopId = React.useRef<string | null>(null);
  useEffect(() => {
    if (!restored) return;
    if (lastStopId.current !== null && lastStopId.current !== selectedStop.id && hasStop) setScreen('board');
    lastStopId.current = selectedStop.id;
  }, [restored, selectedStop.id, hasStop]);

  // Dina hållplatser för Hem: läses ur webbläsaren först efter laddningen (servern vet inget om dem).
  const [homeList, setHomeList] = useState<StopOption[]>([]);
  useEffect(() => {
    if (!restored) return;
    setHomeList(homeStops(favorites, Date.now()));
  }, [restored, favorites, screen]);

  // Hem lär sig vilka tavlor man tittar på, och när en tavla senast visades.
  useEffect(() => {
    if (!restored || screen !== 'board' || tab !== 'trafik' || !hasStop) return;
    // Trogna användare: en gång per dag, hur många dagar senaste veckan (1–7). Bara antalet skickas.
    const visit = recordVisit({ id: selectedStop.id, name: selectedStop.name });
    if (visit && visit.days > 0) track('aktiva_dagar', visit.days, String(Math.min(visit.days, 7)));
    // Aktiva och återkommande användare (lib/usage.mjs): bara etiketter, inget id.
    if (visit && visit.usage.firstToday) track('anvandare', 0, isStandalone() ? 'dag_app' : 'dag_webb');
    if (visit && visit.usage.firstThisWeek) track('anvandare', 0, `vecka_${visit.usage.week}`);
    markBoardShown();
    const timer = setInterval(() => markBoardShown(), 60_000);
    return () => clearInterval(timer);
  }, [restored, screen, tab, hasStop, selectedStop.id, selectedStop.name]);

  // Mätpunkter utan kakor (lib/track.ts).
  const startedAt = React.useRef(Date.now());
  const interacted = React.useRef(false);
  const cardShownRef = React.useRef(false);
  useEffect(() => {
    const onDown = () => {
      interacted.current = true;
    };
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      const secs = (Date.now() - startedAt.current) / 1000;
      // Tittade och gick: under 15 s utan ett enda tryck. Med ett kort överst är det ett bra besök.
      if (!interacted.current && secs < 15) track('tittade_och_gick', secs, cardShownRef.current ? 'kort' : 'utan');
    };
    document.addEventListener('pointerdown', onDown, { once: true });
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);
  const firstStopId = React.useRef<string | null>(null);
  useEffect(() => {
    if (!restored || !hasStop) return;
    if (firstStopId.current === null) {
      firstStopId.current = selectedStop.id;
      return;
    }
    // Fel hållplats öppnades: byte inom 10 sekunder från start.
    if (selectedStop.id !== firstStopId.current && Date.now() - startedAt.current < 10_000) track('byte_snabbt');
  }, [restored, hasStop, selectedStop.id]);

  /** Efter att en hållplats valts: fäll ihop inställningarna och visa tavlan. */
  function showBoard() {
    setControlsOpen(false);
    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        document.getElementById('avgangstavla')?.scrollIntoView({
          behavior: reduce ? 'auto' : 'smooth',
          block: 'start',
        });
      });
    }
  }

  // Listan hämtas när tavlan väl visas, så att den inte tävlar med avgångarna.
  useEffect(() => {
    if (!restored) return;
    const t = setTimeout(() => {
      loadStopIndex().then((index) => {
        if (index) setStopIndex(index);
      });
    }, 1500);
    return () => clearTimeout(t);
  }, [restored]);

  // Sidans egen hållplats så länge tavlan visar den (eller stationen den hör till, så att
  // /t-centralen-t-bana stannar på sin sida), annars den valda hållplatsens sida.
  const stationPage =
    page && sameStation(page.id, selectedStop.id) ? page : stopPageFor(stopIndex, selectedStop.id);

  // Bakåt i webbläsaren och svep bakåt på telefonen går ett steg tillbaka i appen (tavla till Start,
  // Min resa till Avgångar) i stället för att lämna den (granskningen 29 nov, punkt 16). Varje byte
  // av flik eller skärm blir ett steg i historiken, och adressen sätts som förut av effekten nedan.
  const navKey = `${tab}:${tab === 'trafik' ? screen : ''}`;
  const lastNav = React.useRef<string | null>(null);
  const navFromPop = React.useRef(false);
  useEffect(() => {
    if (!restored || typeof window === 'undefined') return;
    try {
      if (lastNav.current === null) {
        lastNav.current = navKey;
        window.history.replaceState({ ...(window.history.state || {}), nav: navKey }, '');
        return;
      }
      if (lastNav.current === navKey) return;
      lastNav.current = navKey;
      if (navFromPop.current) {
        navFromPop.current = false;
        return;
      }
      window.history.pushState({ ...(window.history.state || {}), nav: navKey }, '');
    } catch {
      // Historiken går inte att skriva (inbäddad vy): appen fungerar som förut.
    }
  }, [restored, navKey]);
  useEffect(() => {
    function onPop(e: PopStateEvent) {
      const nav = (e.state as { nav?: unknown } | null)?.nav;
      if (typeof nav !== 'string' || nav === lastNav.current) return;
      const [toTab, toScreen] = nav.split(':');
      if (toTab !== 'trafik' && toTab !== 'resa' && toTab !== 'flyg') return;
      navFromPop.current = true;
      setTab(toTab as AppTab);
      if (toTab === 'trafik') setScreen(toScreen === 'board' ? 'board' : 'home');
      setControlsOpen(false);
      window.scrollTo({ top: 0 });
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!restored) return;
    // På en flygplatssida (/flyg/arlanda) står adressen kvar så länge Flyg visas.
    if (hasStop && !(initialAirport && tab === 'flyg')) saveState({ stop: selectedStop, direction, region }, initialStop, stationPage?.slug);
    // På Hem är adressen startsidan: en omladdning ger Hem, och ingen hållplatstext följer med.
    if (screen === 'home' && tab === 'trafik' && typeof window !== 'undefined' && window.location.pathname + window.location.search !== '/') {
      window.history.replaceState(window.history.state, '', `/${window.location.hash}`);
    }
  }, [restored, hasStop, selectedStop, direction, region, stationPage?.slug, screen, tab]);

  /** Byt hållplats från stationsbladet (grannhållplatserna). */
  function selectStopFromSheet(picked: StopOption) {
    const stop = groupedStop(picked);
    setSelectedStop(stop);
    setRecentStops((list) => rememberStop(list, stop));
    const stopRegion = regionForStop(stop.id);
    if (stopRegion !== 'all') setRegion(stopRegion);
    setStationOpen(false);
    showBoard();
  }

  const currentRegionObj = REGIONS.find((r) => r.key === region) || REGIONS[0];

  function handleRegionChange(newRegion: RegionKey) {
    setRegion(newRegion);
    // Regionen byter bara snabbvalen; tavlan står kvar tills man väljer en hållplats.
    setStationQuery('');
    setSuggestions([]);
  }

  useEffect(() => {
    const q = stationQuery.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(() => {
      setSearchingStops(true);
      fetch(`/api/trafik?action=search&q=${encodeURIComponent(q)}`)
        .then((res) => res.json())
        .then(async (data) => {
          const found = mergeStops(data.stops || []);
          // Inga träffar: förslag för stavfel från hållplatslistan, samma som sökfältet på startsidan.
          if (!found.length) {
            const index = await loadStopIndex();
            if (index) found.push(...fuzzyStops(q, index.list, 3).map((p) => ({ id: p.id, name: p.name, place: p.place, modes: p.modes })));
          }
          setSuggestions(found);
          setSearchingStops(false);
        })
        .catch(() => {
          setSearchingStops(false);
        });
    }, 250);

    // Sökavhopp: ett sökord som står kvar i 30 sekunder utan att något valts.
    const gaveUp = setTimeout(() => track('sokavhopp'), 30_000);
    return () => {
      clearTimeout(timer);
      clearTimeout(gaveUp);
    };
  }, [stationQuery]);

  useEffect(() => {
    if (!restored || !hasStop) return;
    let active = true;
    let hasData = false;
    setLoading(true);
    setErrorMsg(null);
    setUpdatedAt(null);
    setDisruptions([]);
    setStopCoords(null);

    const url = boardUrl(selectedStop.id, selectedStop.name, direction);
    function load() {
      // Första gången kan svaret redan vara på väg (startat i <head>, lib/prefetch.ts).
      const early = hasData ? null : takePrefetch(url);
      (early || fetch(url))
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(t(data.error || 'Fel vid hämtning', 'Could not load the board.'));
          // Satt av service workern när nätet inte svarade och en sparad tavla visas.
          const savedAt = Number(res.headers.get('X-Alltiditid-Sparad')) || 0;
          return { ...data, savedAt };
        })
        .then((data) => {
          if (!active) return;
          // En uppdatering av en tavla som redan syns: raderna glider på plats och de som gått tonar ut.
          const refresh = hasData;
          const apply = () => {
            setOffline(data.savedAt > 0);
            const list: Departure[] = Array.isArray(data.departures) ? data.departures : [];
            if (!hasData) markFirstBoard(list.length);
            hasData = true;
            if (trackMemory.current.url !== url) trackMemory.current = { url, map: new Map() };
            setDepartures(markTrackChanges(trackMemory.current.map, list, Date.now()));
            // Servern svarar med sin sparade tavla (stale) när källorna inte svarar: visa
            // tavlans egen tid så att varningen "uppdateras inte" syns.
            const serverSaved = data.stale && data.updatedAt ? Date.parse(data.updatedAt) : 0;
            if (data.savedAt === 0 && !serverSaved) saveLastBoard(url, list, Array.isArray(data.disruptions) ? data.disruptions : []);
            setErrorMsg(null);
            setLoading(false);
            setUpdatedAt(data.savedAt > 0 ? new Date(data.savedAt) : serverSaved > 0 ? new Date(serverSaved) : new Date());
            setNow(Date.now());
            setSource(data.source === 'resrobot' ? 'resrobot' : 'trafiklab-realtime');
            setTimetableEmpty(Boolean(data.timetableEmpty));
            setDisruptions(Array.isArray(data.disruptions) ? data.disruptions : []);
            if (data.stop && Number.isFinite(data.stop.lat) && Number.isFinite(data.stop.lon)) {
              setStopCoords({ lat: data.stop.lat, lon: data.stop.lon });
            }

            setOnBoardTrip((prev) => {
              if (!prev) return null;
              const match = list.find((item) => item.id === prev.id);
              // Finns resan inte längre på tavlan (t.ex. har gått) slutar den uppdateras: markera det.
              return match || { ...prev, gone: true };
            });
          };
          if (refresh) withTransition(apply, { onlyNearTop: true });
          else apply();
        })
        .catch(() => {
          if (!active) return;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) setOffline(true);
          // Vid en misslyckad automatisk uppdatering behålls den senaste tavlan.
          if (!hasData) {
            // Första hämtningen misslyckades: visa den senast sparade tavlan nedtonad om den finns,
            // annars ett fel med "Försök igen". Serverns feltext visas aldrig rakt av.
            const last = loadLastBoard(url);
            if (last) {
              setDepartures(last.departures);
              setDisruptions(last.disruptions || []);
              setUpdatedAt(new Date(last.at));
              setErrorMsg(null);
            } else {
              setErrorMsg(t('Tavlan gick inte att hämta just nu.', 'The board could not be loaded right now.'));
            }
          }
          setLoading(false);
        });
    }

    load();

    // Uppdatera tavlan automatiskt, men bara när fliken syns.
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) load();
    }, REFRESH_INTERVAL_MS);
    function handleVisibility() {
      if (!document.hidden) load();
    }
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [restored, hasStop, selectedStop, direction, retryTick]);

  // Min resa på en annan hållplats än tavlan: hämta den hållplatsen också, lika ofta.
  const tripOnBoard = Boolean(myTrip && myTrip.stopId === selectedStop.id && direction === 'departures');
  useEffect(() => {
    if (!restored || !myTrip || tripOnBoard) return;
    let active = true;
    setTripLoading(true);
    setTripDepartures([]);
    const url = boardUrl(myTrip.stopId, myTrip.stopName, 'departures');
    function load() {
      fetch(url)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error('fel'))))
        .then((data) => {
          if (!active) return;
          setTripDepartures(Array.isArray(data.departures) ? data.departures : []);
          setTripLoading(false);
        })
        .catch(() => {
          if (active) setTripLoading(false);
        });
    }
    load();
    const interval = setInterval(() => {
      if (!document.hidden) load();
    }, REFRESH_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [restored, myTrip, tripOnBoard]);

  // Klockan tickar så att avgångar som redan gått försvinner även mellan hämtningarna.
  // När en avgång försvinner glider raderna under upp i stället för att hoppa (Apple-juryn, punkt 2).
  const departuresRef = React.useRef<Departure[]>([]);
  departuresRef.current = departures;
  useEffect(() => {
    let last = Date.now();
    const tick = setInterval(() => {
      const next = Date.now();
      const gone = departuresRef.current.some((d) => {
        const at = parseLocal(d.expectedAt);
        // Försvinner i just det här ticket: gick ut över gränsen mellan förra och nuvarande tick.
        // Samma frist som filtret nedan (tåg 2 min), annars försvann tågraderna utan animation.
        const grace = d.trainNumber && (d.transportMode === 'train' || d.transportMode === 'commuter') ? 2 * DEPARTED_GRACE_MS : DEPARTED_GRACE_MS;
        return !d.pending && at !== null && at + grace >= last && at + grace < next;
      });
      last = next;
      if (gone) withTransition(() => setNow(next), { onlyNearTop: true, kind: 'gone' });
      else setNow(next);
    }, CLOCK_TICK_MS);
    return () => clearInterval(tick);
  }, []);

  // Trafikslagen som faktiskt går från hållplatsen just nu, för valen på tavlan.
  // Det valda visas alltid, så att det går att välja bort även om det inte längre finns.
  const boardModes = useMemo(
    // Pågatåg och Krösatåg räknas under Tåg (PR 250): de ger ingen egen Pendel-knapp, och en
    // hållplats med bara Pågatåg får knappen Tåg (veckosvepet 14 dec).
    () =>
      BOARD_MODES.filter(
        (m) =>
          m.key === mode ||
          departures.some((d) => (m.key === 'commuter' ? d.transportMode === 'commuter' && !modeMatches(d, 'train') : modeMatches(d, m.key)))
      ),
    [departures, mode]
  );

  // Namnen på hållplatsen man tittar på. Sidans egen hållplats bara när det är den som visas,
  // annars skulle tåg mot den förra hållplatsen försvinna när man byter i appen.
  const ownStopNames = [selectedStop.name, selectedStop.shortName, initialStop && initialStop.id === selectedStop.id ? initialStop.name : ''];
  const queryLower = filterText.trim().toLowerCase();
  const filtered = departures.filter((d) => {
    const expected = parseLocal(d.expectedAt);
    // Tåg som står kvar efter sin tid ligger kvar tills Trafikverket säger att de gått.
    // Ett tåg ligger kvar två minuter efter sin tid i stället för en, så att det inte blinkar bort
    // innan nästa hämtning hinner märka det "Inväntar avgång" (Nils 11 dec 2026).
    const grace = d.trainNumber && (d.transportMode === 'train' || d.transportMode === 'commuter') ? 2 * DEPARTED_GRACE_MS : DEPARTED_GRACE_MS;
    if (!d.pending && expected !== null && expected < now - grace) {
      return false;
    }
    // Står kvar högst 30 min, som servern: en tavla som slutat uppdateras ska inte visa spöktåg.
    if (d.pending && expected !== null && expected < now - 30 * 60_000) {
      return false;
    }

    if (!modeMatches(d, mode)) {
      return false;
    }

    // Ett tåg som slutar här är ingen avgång härifrån, även om källan listar det som avgång
    // ("2024 mot Stockholm C" överst på Stockholm C, UX-revisionen, fynd 2).
    if (direction === 'departures' && goesToStop(d.destination, ownStopNames)) {
      return false;
    }

    if (!queryLower) return true;
    const viaMatch = Array.isArray(d.viaStops)
      ? d.viaStops.some((stopName) => stopName.toLowerCase().includes(queryLower))
      : false;
    return (
      d.destination.toLowerCase().includes(queryLower) ||
      d.line.toLowerCase().includes(queryLower) ||
      (lang === 'en' && lineLabel(d.line, 'en').toLowerCase().includes(queryLower)) ||
      (d.trainNumber ? d.trainNumber.toLowerCase().includes(queryLower) : false) ||
      d.operator.toLowerCase().includes(queryLower) ||
      (d.deviation ? d.deviation.toLowerCase().includes(queryLower) : false) ||
      viaMatch
    );
  });


  function handleSelectOnBoard(item: Departure) {
    setOnBoardTrip(item);
    if (item.status === 'on-time') {
      setRiderStatus('on-time');
    } else if (item.status === 'delayed') {
      setRiderStatus('slightly-late');
    } else {
      setRiderStatus('delayed');
    }
    setCopiedMsg(false);
  }


  // "Jag är ombord" på ett tåg: meddelandet får Hämta-länken till tågets mål, så att den som hämtar
  // ser tåget live och när hen ska åka (granskningen 29 nov, punkt 17). Samma länk som Dela ankomst.
  const [onBoardPickup, setOnBoardPickup] = useState('');
  const onBoardNumber = onBoardTrip && onBoardTrip.transportMode === 'train' && onBoardTrip.directionType !== 'arrivals' ? onBoardTrip.trainNumber || '' : '';
  const onBoardDestination = onBoardTrip?.destination || '';
  useEffect(() => {
    setOnBoardPickup('');
    if (!onBoardNumber) return;
    let alive = true;
    fetch(`/api/trafik?action=train&number=${encodeURIComponent(onBoardNumber)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((j) => {
        const stops: { name: string; signature?: string }[] = Array.isArray(j?.stops) ? j.stops : [];
        if (!alive || !stops.length) return;
        const end = stops.find((s) => stationKey(s.name) === stationKey(onBoardDestination)) || stops[stops.length - 1];
        setOnBoardPickup(pickupLink({ number: onBoardNumber, date: j.date || '', signature: end.signature || '', stop: end.name }));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [onBoardNumber, onBoardDestination]);
  const onBoardMessage = (trip: Departure) =>
    `${buildShareMessage(trip, selectedStop.name, riderStatus, riderNote, lang)}${onBoardPickup ? ` ${t('Hämtar du?', 'Picking me up?')} ${onBoardPickup}` : ''}`;

  async function handleShareTrip(trip: Departure) {
    const text = onBoardMessage(trip);
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `${t('Resestatus', 'Trip status')}: ${selectedStop.name}`,
          text,
          // Länken står redan i texten när den finns.
          ...(onBoardPickup ? {} : { url: 'https://alltiditid.se' }),
        });
        return;
      }
    } catch {
      // Fallback till urklipp
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 3000);
    }
  }

  const isFavorite = favorites.some((s) => s.id === selectedStop.id);

  /** Till Hem: från menyn (Nu), ordmärket och ← Hem på tavlan. */
  function goHome() {
    setAsking(false);
    setScreen('home');
    setControlsOpen(false);
    setTab('trafik');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }

  /** Ordmärket: tillbaka till frågan Vart ska du? */
  function goStart() {
    setControlsOpen(false);
    setAsking(true);
    changeTab('resa');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }

  /** "Sök annan resa till X" från ett inställt sparat kort: Min resa med målet ifyllt och sökt. */
  function planTo(name: string) {
    track('funktion', 0, 'installt_sok_resa');
    setGoal(name);
    setGoalPlace(null);
    setSuggestOpen(false);
    changeTab('resa');
    window.scrollTo({ top: 0 });
    setTimeout(() => document.getElementById('sok-resa')?.click(), 150);
  }

  /** Sidhuvudets Tidtabell och Om tjänsten: byt till rätt vy, rulla dit och flytta fokus (ChatGPT-panelerna, fynd 4). */
  function focusSection(id: string) {
    window.setTimeout(() => {
      // På Hem finns ingen tavla: då är sökfältet vägen till tidtabellen.
      const el = document.getElementById(id) || document.getElementById('sok-allt');
      if (!el) return;
      if (el instanceof HTMLInputElement) {
        el.scrollIntoView({ block: 'center' });
        el.focus({ preventScroll: true });
        return;
      }
      if (el instanceof HTMLDetailsElement) el.open = true;
      const target = (el.querySelector('summary, h1, h2') as HTMLElement | null) || el;
      if (!target.hasAttribute('tabindex') && target.tagName !== 'SUMMARY') target.setAttribute('tabindex', '-1');
      el.scrollIntoView({ block: 'start' });
      target.focus({ preventScroll: true });
    }, 120);
  }
  function goBoardLink() {
    setControlsOpen(false);
    setTab('trafik');
    if (hasStop) setScreen('board');
    focusSection('avgangstavla');
  }
  function goAboutLink() {
    // Texten ligger i Avgångar-vyn, som är dold under Min resa och Flyg.
    setControlsOpen(false);
    setTab('trafik');
    focusSection('om-tjansten');
  }

  // Hållplatsen öppnades från sökfältet: tavlan säger "härifrån" och erbjuder "Resa hit".
  const [searchedStopId, setSearchedStopId] = useState<string | null>(null);

  function openStopFromHome(stop: StopOption, fromSearch = false) {
    setSearchedStopId(fromSearch ? stop.id : null);
    setSelectedStop(stop);
    const stopRegion = regionForStop(stop.id);
    if (stopRegion !== 'all') setRegion(stopRegion);
    setDirection('departures');
    setControlsOpen(false);
    setScreen('board');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }

  /** Menyn: Nu, Min resa och Sök. Sök öppnar sökfältet ovanpå tavlan. */
  /** Menyn: Nu (Hem), Min resa och Flyg. */
  function onMenu(key: MenuKey) {
    if (key === 'trafik') {
      goHome();
      return;
    }
    if (key === 'flyg') track('funktion', 0, 'flyg');
    changeTab(key);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }

  // Min resa: nästa avgångar för den sparade linjen, och vad man tar om den är inställd.
  const tripList = tripOnBoard ? departures : tripDepartures;
  const tripNext = myTrip ? nextForTrip(myTrip, tripList, now, DEPARTED_GRACE_MS) : [];
  const tripAlternative = tripNext[0] ? alternativeFor(tripNext[0], tripList) : null;

  // "Du brukar ta …": samma linje öppnad tre gånger härifrån vid den här tiden.
  const habit = useMemo(() => {
    if (!restored || !hasStop || direction !== 'departures') return null;
    const h = habitFor(selectedStop.id, now);
    if (!h || (myTrip && myTrip.stopId === selectedStop.id && myTrip.key === h.key)) return null;
    return departures.some((d) => groupKey(d) === h.key) ? h : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored, hasStop, direction, selectedStop.id, myTrip, departures]);

  // Min resa utan något sparat: "Vart ska du?" bland avgångarna från tavlans hållplats.
  // Var man är, inskrivet på Hem när positionen är avstängd. Sparas inte.
  const [startAt, setStartAt] = useState<{ name: string; lat: number; lon: number } | null>(null);
  const [goal, setGoal] = useState('');
  // Ny resa: vanlig sökning eller kring en bokad biljett.
  const [ticketPlan, setTicketPlan] = useState(false);
  // Ett valt förslag (hållplats, plats eller adress), och om förslagen visas just nu.
  const [goalPlace, setGoalPlace] = useState<ChosenPlace | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const pickGoal = (p: ChosenPlace) => {
    setGoal(p.name);
    setGoalPlace(p);
    setSuggestOpen(false);
    track('funktion', 0, `mal_${p.kind}`);
  };
  const goalHits = useMemo(() => {
    if (goal.trim().length < 2 || !hasStop) return [];
    return departures.filter((d) => d.status !== 'cancelled' && matchConnection(d, goal).hit).slice(0, 5);
  }, [goal, departures, hasStop]);

  const walkMin = direction === 'departures' && walk.state.kind === 'ready' ? walk.state.minutes : null;
  // Något på tavlan är sent eller inställt: då säger Nästa-kortet "Lugnt" om din (juryn, runda 2).
  const boardTrouble = departures.some((d) => d.status === 'cancelled' || isAlarmDelay(d));
  // Hur långt fram tavlan räcker, så att kortet kan säga "ingen fler inom en timme" (del 2, idé 8).
  const boardUntil = departures.reduce<number | null>((max, d) => {
    const at = parseLocal(d.expectedAt);
    return at !== null && (max === null || at > max) ? at : max;
  }, null);
  const tripCard =
    myTrip && !planned ? (
        <MyTripCard
          onPlan={planTo}
          walkMinutes={myTrip.stopId === selectedStop.id ? walkMin : null}
          stopAt={myTrip.stopId === selectedStop.id ? walk.stopAt : null}
          boardTrouble={myTrip.stopId === selectedStop.id && boardTrouble}
          boardUntil={myTrip.stopId === selectedStop.id ? boardUntil : null}
          trip={myTrip}
          onHome={screen === 'home'}
          stopDistance={distanceTo(myTrip.stopId, myTrip.stopName)}
          next={tripNext}
          alternative={tripAlternative}
          loading={tripOnBoard ? loading : tripLoading}
          now={now}
          showingStop={myTrip.stopId === selectedStop.id}
          onShowStop={() => {
            setSelectedStop({ id: myTrip.stopId, name: myTrip.stopName });
            const stopRegion = regionForStop(myTrip.stopId);
            if (stopRegion !== 'all') setRegion(stopRegion);
            setDirection('departures');
            setControlsOpen(false);
            setTab('trafik');
          }}
          onRemove={() => {
            setMyTrip(null);
            storeMyTrip(null);
          }}
        />
    ) : null;
  // Dator: Nästa-kortet står överst i vänsterkolumnen i mobilbredd, med siffran i full storlek,
  // och tavlan får hela högerkolumnen (Vägen till 10 del 2, idé 6). Skyltläget har samma upplägg.
  const cardInSide = wide && screen === 'board' && tab === 'trafik';
  const tripCardInSide = Boolean(cardInSide && myTrip && !planned && myTrip.stopId === selectedStop.id);
  // Sparade kort i ordning. Under Avgångar visas det första i sin helhet och resten som en rad var,
  // så att sökfältet och stationerna får plats i första vyn (granskningen 29 nov, punkt 18).
  // Under Min resa visas alla hela.
  const savedCards: { key: string; summary: string; node: React.ReactNode }[] = [];
  if (planned) savedCards.push({ key: 'resa', summary: `${t('Resa till', 'Trip to')} ${planned.to} · ${planned.trip.dep}`, node: <PlannedTripCard
          planned={planned}
          now={now}
          onRemove={() => {
            setPlanned(null);
            storePlannedTrip(null);
          }}
          onUpdate={(next) => {
            setPlanned(next);
            storePlannedTrip(next, true);
          }}
        /> });
  if (myFlight) savedCards.push({ key: 'flyg', summary: `${t('Mitt flyg', 'My flight')} ${myFlight.flightId} · ${myFlight.scheduledAt.slice(11, 16)}`, node: <MyFlightCard saved={myFlight} now={now} onRemove={() => storeMyFlight(null)} /> });
  if (myTrain) savedCards.push({ key: 'tag', summary: `${t('Mitt tåg', 'My train')} ${myTrain.number}`, node: <MyTrainCard
          train={myTrain}
          onPlan={planTo}
          onOpen={() => {
            setStationOpen(false);
            setPickByte(false);
            setTrainNumber(myTrain.number);
          }}
          onPickByte={() => {
            setStationOpen(false);
            setPickByte(true);
            setTrainNumber(myTrain.number);
          }}
          onRemove={() => {
            setMyTrain(null);
            storeMyTrain(null);
          }}
        /> });
  // En sparad resa i taget: med en planerad resa visas inte en sparad avgång bredvid.
  if (tripCard && !tripCardInSide) savedCards.push({ key: 'avgang', summary: '', node: tripCard });
  const journeyCards = (
    <>
      {savedCards.map((c) => (
        <React.Fragment key={c.key}>{c.node}</React.Fragment>
      ))}
    </>
  );
  // Sena och inställda resor som är kvar att söka för. Det som syns på resans eget kort visas inte två gånger.
  const claimList = (
    <ClaimList
      skip={[
        planned ? plannedClaimId(planned) : '',
        myTrain ? trainClaimId(myTrain.number, myTrain.date) : '',
        myFlight ? flightClaimId(myFlight.flightId, myFlight.scheduledAt) : '',
      ].filter(Boolean)}
    />
  );
  const journeyCardsBrief = (
    <>
      {savedCards.map((c, i) =>
        i === 0 || !c.summary ? (
          <React.Fragment key={c.key}>{c.node}</React.Fragment>
        ) : (
          <button key={c.key} type="button" className="saved-brief press" onClick={() => changeTab('resa')}>
            <span>{c.summary}</span>
            <span aria-hidden="true">→</span>
            <span className="sr-only">{t('Visa under Min resa', 'Show under My trip')}</span>
          </button>
        )
      )}
    </>
  );
  // Fliken och bokmärket heter som hållplatsen man tittar på, även när man bytt hållplats i appen
  // eller kom via en delad länk (/?h=…). På Hem står det allmänna namnet.
  useEffect(() => {
    if (!restored) return;
    const onBoard = screen === 'board' && hasStop && selectedStop.name;
    // Varje flik har sitt eget namn, så att skärmläsare och flikraden i webbläsaren säger var man är.
    document.title =
      tab === 'resa'
        ? `${t('Min resa', 'My trip')} | alltid i tid`
        : tab === 'flyg' && initialAirport && airportByIata(initialAirport)?.name
        ? // Flygplatssidan (/flyg/arlanda) behåller sitt namn från servern, för sök och delning.
          `${airportByIata(initialAirport)?.name} – ${t('avgångar och ankomster i realtid', 'departures and arrivals in real time')} | alltid i tid`
        : tab === 'flyg'
        ? `${t('Flyg', 'Flights')} | alltid i tid`
        : onBoard
        ? `${selectedStop.name} – ${t('avgångar i realtid', 'departures in real time')} | alltid i tid`
        : t('alltid i tid – avgångar och ankomster i realtid', 'alltid i tid – departures and arrivals in real time');
  }, [restored, screen, tab, hasStop, selectedStop.name, t, initialAirport]);

  // Din avgång utan att något är sparat: linjen du brukar ta, annars nästa avgång du hinner.
  // Svaret på "när går min?" står då alltid överst, utan ett enda tryck.
  const autoTrip = useMemo(() => {
    if (!restored || !hasStop || direction !== 'departures' || departures.length === 0) return null;
    // En planerad resa långt fram (i morgon) är en kompakt rad: då behövs ändå svaret för nu.
    if (myTrain || (planned && isNear(planned, now)) || (myTrip && myTrip.stopId === selectedStop.id)) return null;
    const upcoming = departures.filter((d) => {
      const at = parseLocal(d.expectedAt);
      if (d.status === 'cancelled' || at === null) return false;
      // Ett tåg mot stationen man står på (slutar här) är aldrig svaret.
      if (goesToStop(d.destination, ownStopNames)) return false;
      // Samma trafikslag som tavlan visar.
      if (!modeMatches(d, mode)) return false;
      // En avgång som går nu hinner man inte: minst en minut kvar.
      if (walkMin === null) return at >= now + 60_000;
      return walkVerdict(Math.floor((at - now) / 60000), walkMin, platformMinutes(d.transportMode)).kind !== 'missed';
    });
    // Utan vana: hållplatsens huvudtrafikslag, så att Malmö C visar tåget och inte bussen utanför.
    const pick =
      (habit && upcoming.find((d) => groupKey(d) === habit.key)) || pickNextDeparture(upcoming, (d) => parseLocal(d.expectedAt));
    if (!pick) return null;
    const reason = habit && groupKey(pick) === habit.key ? ('habit' as const) : ('next' as const);
    // Kortet säger alltid vad det visar ("Nästa tåg", "Nästa buss"), oavsett filter, så att
    // samma tåg inte heter "Nästa tåg" under Alla och "Nästa avgång" under Tåg (juryn, runda 3).
    const byMode = reason === 'next' ? pick.transportMode : undefined;
    return { trip: tripFrom(pick, selectedStop.id, selectedStop.name), reason, byMode, pickId: pick.id };
  }, [restored, hasStop, direction, departures, myTrain, planned, myTrip, selectedStop.id, selectedStop.name, selectedStop.shortName, initialStop?.name, habit, walkMin, now, mode]);
  // Samma regel som valet: de avgångar som går om minst en minut (gångtid av).
  // Kortet börjar på den avgång som valdes, aldrig på en tidigare av samma linje som man inte hinner:
  // annars stod en borttagen resas "Nu · Hinner inte" kvar överst, som om den fastnat.
  const autoNext = autoTrip ? autoNextFrom(autoTrip.trip, autoTrip.pickId, departures, now, DEPARTED_GRACE_MS, walkMin === null) : [];
  // Avgången som kortet överst visar, så att tavlans Gå nu gäller samma avgång (N3).
  const focusDepartureId = autoTrip ? autoNext[0]?.id ?? null : myTrip && !planned && myTrip.stopId === selectedStop.id ? tripNext[0]?.id ?? null : null;
  const autoCard = autoTrip ? (
    <MyTripCard
      trip={autoTrip.trip}
      onHome={screen === 'home'}
      stopDistance={distanceTo(autoTrip.trip.stopId, autoTrip.trip.stopName)}
      next={autoNext}
      alternative={autoNext[0] ? alternativeFor(autoNext[0], departures) : null}
      loading={loading}
      now={now}
      showingStop
      onShowStop={() => {}}
      onRemove={() => {}}
      auto={autoTrip.reason}
      autoMode={autoTrip.byMode}
      walkMinutes={walkMin}
      stopAt={walk.stopAt}
      boardTrouble={boardTrouble}
      boardUntil={boardUntil}
      pendingEarlier={pendingEarlierFor(autoTrip.pickId, departures)}
      onSave={() => {
        setMyTrip(autoTrip.trip);
        storeMyTrip(autoTrip.trip);
        track('funktion', 0, autoTrip.reason === 'habit' ? 'vanor' : 'min_resa');
      }}
    />
  ) : null;
  cardShownRef.current = Boolean(myFlight || myTrain || myTrip || planned || autoTrip);

  return (
    <div id="alltiditid-app" className="app-shell" style={{ maxWidth: '860px', margin: '0 auto' }}>
      {/* Målet finns på alla flikar, även Hem (granskningen 29 nov, punkt 13). */}
      <a href="#innehall" className="skip-link">
        {t('Hoppa till innehållet', 'Skip to content')}
      </a>
      <Header onContactClick={() => setActiveInfoTab('contact')} onHome={goStart} onBoardLink={goBoardLink} onAboutLink={goAboutLink} />
      <main id="innehall" tabIndex={-1} style={{ outline: 'none' }}>
      <ModeTabs
        active={tab === 'resa' ? 'resa' : tab === 'flyg' ? 'flyg' : 'trafik'}
        onChange={onMenu}
        hasJourney={Boolean(myFlight || myTrain || myTrip || planned)}
      />
      {tab === 'flyg' && initialAirport && !restored ? (
        // Flygtavlan laddas bara i webbläsaren. Flygplatssidan (/flyg/arlanda) får ändå sin rubrik
        // i HTML:en, så att sökmotorerna ser vilken flygplats sidan gäller.
        <h1 style={{ fontSize: 'var(--fs-5)', fontStretch: 'var(--stretch-head)', fontWeight: 800, lineHeight: 1.05, margin: '0 0 12px', color: colors.text }}>
          {airportByIata(initialAirport)?.name}
        </h1>
      ) : null}
      {tab === 'flyg' ? <FlightView initialAirport={flightAirport} /> : null}
      {/* Texten om flygplatsen, på flygplatsens egen sida (/flyg/arlanda). */}
      {tab === 'flyg' && initialAirport ? intro : null}
      {tab === 'resa' && asking ? (
        <div className="resa-column">
          {myFlight || myTrain || myTrip || planned ? journeyCards : null}
          {claimList}
          <AskStart
            onStartAt={setStartAt}
            onDepartures={goHome}
            onGoal={(text, place) => {
              // Samma sökning som fältet i Min resa: målet ifyllt och sökt direkt.
              setGoal(text);
              setGoalPlace(place || null);
              setSuggestOpen(false);
              setAsking(false);
              window.scrollTo({ top: 0 });
              setTimeout(() => document.getElementById('sok-resa')?.click(), 120);
            }}
          />
          <YearPass />
        </div>
      ) : tab === 'resa' ? (
        <section aria-label={t('Min resa', 'My trip')} className="resa-column" style={{ marginBottom: '24px' }}>
          <h1 style={{ fontSize: 'var(--fs-5)', fontWeight: 800, margin: '0 0 14px' }}>{t('Min resa', 'My trip')}</h1>
          {myFlight || myTrain || myTrip || planned ? (
            <>
              <h2 style={sectionLabel}>{t('Sparad', 'Saved')}</h2>
              {journeyCards}
              {replaced ? (
                <p role="status" style={{ margin: '0 0 14px', fontSize: 'var(--fs-2)' }}>
                  {t(
                    `Din sparade avgång mot ${replaced.trip.destination} togs bort. En sparad resa i taget.`,
                    `Your saved departure to ${replaced.trip.destination} was removed. One saved trip at a time.`
                  )}{' '}
                  <button
                    type="button"
                    className="row-link"
                    style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', minWidth: '44px', padding: 0, border: 'none', background: 'none', color: 'inherit', font: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}
                    onClick={() => {
                      setMyTrip(replaced.trip);
                      storeMyTrip(replaced.trip);
                      setPlanned(replaced.planned);
                      storePlannedTrip(replaced.planned);
                      setReplaced(null);
                    }}
                  >
                    {t('Ångra', 'Undo')}
                  </button>
                </p>
              ) : null}
            </>
          ) : null}
          {claimList}
            <h2 style={{ ...sectionLabel, marginTop: myFlight || myTrain || myTrip || planned ? '22px' : 0 }}>{t('Ny resa', 'New trip')}</h2>
            <div style={{ borderTop: `1px solid ${colors.text}`, paddingTop: '14px' }}>
              <label htmlFor="vart-ska-du" style={{ display: 'block', fontSize: 'var(--fs-3)', fontWeight: 700 }}>
                {t('Vart ska du?', 'Where are you going?')}
              </label>
              <div style={{ position: 'relative', marginTop: '6px' }}>
                <input
                  spellCheck={false}
                  id="vart-ska-du"
                  type="text"
                  autoComplete="off"
                  value={goal}
                  enterKeyHint="search"
                  role="combobox"
                  aria-expanded={suggestOpen}
                  aria-controls="vart-ska-du-lista"
                  onChange={(e) => {
                    setGoal(e.target.value);
                    setGoalPlace(null);
                    setSuggestOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (listKey(e, 'vart-ska-du-lista')) return;
                    // Sök på tangentbordet startar resesökningen.
                    if (e.key === 'Escape') setSuggestOpen(false);
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setSuggestOpen(false);
                      (e.currentTarget as HTMLInputElement).blur();
                      document.getElementById('sok-resa')?.click();
                    }
                  }}
                  placeholder={ticketPlan ? t('Slutmålet, om du ska vidare', 'Final destination, if you go further') : t('Hållplats, adress eller tåg', 'Stop, address or train')}
                  style={{ ...textInput(colors.borderStrong), display: 'block', minHeight: '48px', fontSize: 'var(--fs-3)', paddingRight: '48px' }}
                />
                {goal ? (
                  // Rensa: tömmer fältet och tar bort resultaten.
                  <button
                    type="button"
                    onClick={() => {
                      setGoal('');
                      setGoalPlace(null);
                      setSuggestOpen(false);
                      document.getElementById('vart-ska-du')?.focus();
                    }}
                    aria-label={t('Rensa', 'Clear')}
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: 0,
                      width: '48px',
                      height: '48px',
                      border: 'none',
                      background: 'none',
                      color: colors.textDim,
                      fontSize: 'var(--fs-5)',
                      cursor: 'pointer',
                    }}
                  >
                    ×
                  </button>
                ) : null}
              </div>
              {/* Ett fält först. Biljetten är ett tillval under fältet, inte en egen väg. */}
              <button
                type="button"
                aria-pressed={ticketPlan}
                onClick={() => setTicketPlan(!ticketPlan)}
                style={{
                  display: 'block',
                  minHeight: '44px',
                  padding: 0,
                  border: 'none',
                  background: 'none',
                  color: colors.text,
                  fontSize: 'var(--fs-2)',
                  fontWeight: 700,
                  textAlign: 'left',
                  textDecoration: 'underline',
                  textUnderlineOffset: '3px',
                  cursor: 'pointer',
                }}
              >
                {ticketPlan
                  ? t('Planerar från din biljett · Sök utan biljett i stället', 'Planning from your ticket · Search without a ticket instead')
                  : t('Har du redan en biljett? Ange tåg eller flyg', 'Already have a ticket? Enter the train or flight')}
              </button>
              {/^\d{2,5}$/.test(goal.trim()) && !ticketPlan ? (
                // Bara siffror: ett tågnummer. Följ tåget direkt, samma som det gamla "Följ bara ett tåg".
                <button
                  type="button"
                  onClick={() => {
                    const next = myTrainFor(goal.trim());
                    setMyTrain(next);
                    storeMyTrain(next);
                    setGoal('');
                    setSuggestOpen(false);
                    track('funktion', 0, 'mitt_tag');
                  }}
                  style={{ display: 'block', width: '100%', minHeight: '48px', marginTop: '4px', border: 'none', background: colors.text, color: colors.bg, fontWeight: 700, fontSize: 'var(--fs-3)', cursor: 'pointer' }}
                >
                  {t(`Följ tåg ${goal.trim()}`, `Follow train ${goal.trim()}`)}
                </button>
              ) : null}
              {ticketPlan && /^\d{2,5}$/.test(goal.trim()) ? (
                // Numret hamnade i målrutan: säg var det ska stå i stället.
                <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-2)', color: colors.textSoft }}>
                  {t(
                    `Ser ut som ett tågnummer. Skriv ${goal.trim()} under Din biljett, och vart du ska här ovan.`,
                    `Looks like a train number. Type ${goal.trim()} under Your ticket, and where you are going above.`
                  )}
                </p>
              ) : ticketPlan && goal.trim().length < 2 ? (
                <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                  {t(
                    'Skriv tåg- eller flightnumret under Din biljett, så räknar vi baklänges när du ska gå. Ska du längre än biljetten går, skriv slutmålet här ovan.',
                    'Type the train or flight number under Your ticket, and we work back to when you should leave. Going further than the ticket, type the final destination above.'
                  )}
                </p>
              ) : null}
              {!goal.trim() && !ticketPlan && !(myFlight || myTrain || myTrip || planned) ? (
                // Tom Min resa: visa vad man får innan man skriver, och de senaste hållplatserna som genvägar.
                <div style={{ marginTop: '18px' }}>
                  {recentStops.length ? (
                    <>
                      <h2 style={sectionLabel}>{t('Senast', 'Recent')}</h2>
                      <ul style={{ listStyle: 'none', margin: '0 0 18px', padding: 0, borderTop: `1px solid ${colors.text}` }}>
                        {recentStops.slice(0, 3).map((stop) => (
                          <li key={stop.id} style={{ borderBottom: `1px solid ${colors.border}` }}>
                            <button
                              type="button"
                              onClick={() => {
                                setGoal(stop.name);
                                setGoalPlace(null);
                                setSuggestOpen(true);
                              }}
                              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', minHeight: '44px', padding: 0, border: 'none', background: 'none', color: colors.text, fontSize: 'var(--fs-3)', fontWeight: 400, textAlign: 'left', cursor: 'pointer' }}
                            >
                              <span>{t(`Till ${stop.name}`, `To ${stop.name}`)}</span>
                              <span aria-hidden="true" style={{ color: colors.textDim }}>→</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                  <h2 style={sectionLabel}>{t('Exempel på en resa', 'Example trip')}</h2>
                  <ol aria-label={t('Exempel på en resa', 'Example trip')} style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: `1px solid ${colors.text}`, color: colors.textDim, fontSize: 'var(--fs-2)' }}>
                    {[
                      [t('Gå 11:31', 'Leave 11:31'), t('4 min till Odenplan · 3 min marginal', '4 min to Odenplan · 3 min margin')],
                      [t('Pendeltåg 41 · 11:38', 'Commuter train 41 · 11:38'), t('Från Odenplan · mot Södertälje centrum', 'From Odenplan · to Södertälje centrum')],
                      [t('Framme 11:41', 'Arrive 11:41'), t('Stockholm City', 'Stockholm City')],
                    ].map(([a, b]) => (
                      <li key={a} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '10px 0', borderBottom: `1px solid ${colors.border}` }}>
                        <strong style={{ color: colors.text, fontWeight: 700 }}>{a}</strong>
                        <span style={{ textAlign: 'right' }}>{b}</span>
                      </li>
                    ))}
                  </ol>
                  <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                    {t(
                      'Skriv vart du ska, så räknar vi när du ska gå och följer resan i realtid. Har du en biljett räknar vi baklänges från den.',
                      'Type where you are going and we work out when to leave and follow the trip in real time. With a ticket we work back from it.'
                    )}
                  </p>
                </div>
              ) : null}
              {suggestOpen ? (
                <PlaceSuggest text={goal} nearStopId={hasStop ? selectedStop.id : undefined} onPick={pickGoal} />
              ) : null}
              <JourneyPlan
                goal={goal}
                place={goalPlace}
                onPlace={pickGoal}
                onClear={() => {
                  setGoal('');
                  setGoalPlace(null);
                }}
                fromId={hasStop ? selectedStop.id : ''}
                fromName={hasStop ? selectedStop.name : ''}
                startAt={startAt}
                ticket={ticketPlan}
                savedKey={planned ? `${planned.trip.depDate} ${planned.trip.dep}` : ''}
                onSave={(to, from, trip, ticket, startAlt, access) => {
                  const next = {
                    to,
                    from,
                    trip,
                    savedAt: Date.now(),
                    ...(ticket ? { anchor: ticket.anchor, backup: ticket.backup } : {}),
                    ...(startAlt ? { startAlt } : {}),
                    ...(access ? { access } : {}),
                  };
                  // En sparad resa i taget: den planerade ersätter en sparad avgång, så att det inte blir två kort.
                  // Det sägs, och går att ångra (granskningen 29 nov, punkt 3).
                  setReplaced(myTrip ? { trip: myTrip, planned } : null);
                  setPlanned(next);
                  storePlannedTrip(next);
                  setMyTrip(null);
                  storeMyTrip(null);
                  // Upp till det sparade kortet, där också Ångra står (granskningen varv två, punkt 7).
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
              {goal.trim().length >= 2 && hasStop && goalHits.length > 0 ? (
                <p
                  style={{
                    margin: '18px 0 0',
                    fontFamily: 'var(--font-display)',
                    fontStretch: 'var(--stretch-wide)',
                    fontSize: 'var(--fs-1)',
                    fontWeight: 700,
                    letterSpacing: '0.01em',
                    color: colors.textDim,
                  }}
                >
                  {t(`Direkt från ${selectedStop.name}`, `Direct from ${selectedStop.name}`)}
                </p>
              ) : null}
              {goal.trim().length >= 2 ? (
                !hasStop || goalHits.length === 0 ? null : (
                  <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0 }}>
                    {goalHits.map((d) => (
                      <li
                        key={d.id}
                        style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '52px', borderBottom: `1px solid ${colors.border}` }}
                      >
                        <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-3)' }}>
                          <strong>{lineLabel(d.line, lang)}</strong> {t('mot', 'to')} {d.destination}
                          <span style={{ display: 'block', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                            {t('från', 'from')} {selectedStop.name} · {d.newTime || d.estimatedTime || d.scheduledTime}
                            {d.track ? ` · ${d.track}` : ''}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (d.trainNumber && (d.transportMode === 'train' || d.transportMode === 'commuter')) {
                              const next = myTrainFor(d.trainNumber);
                              setMyTrain(next);
                              storeMyTrain(next);
                              track('funktion', 0, 'mitt_tag');
                            } else {
                              const next = tripFrom(d, selectedStop.id, selectedStop.name);
                              setMyTrip(next);
                              storeMyTrip(next);
                              track('funktion', 0, 'min_resa');
                              track('nyckel', 0, 'spara_resa');
                            }
                            setGoal('');
                            setGoalPlace(null);
                          }}
                          style={{
                            minHeight: '44px',
                            padding: '0 14px',
                            borderRadius: 'var(--radius-control)',
                            border: 'none',
                            backgroundColor: colors.accentStrong,
                            color: colors.onAccent,
                            fontSize: 'var(--fs-2)',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {t('Följ', 'Follow')}
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </div>
        </section>
      ) : null}
      <div>

      {trainNumber && !onBoardTrip ? <SheetBackdrop onClose={() => { setTrainNumber(null); setPickByte(false); }} /> : null}
      {stationOpen && !onBoardTrip && !trainNumber && !tripRef ? <SheetBackdrop onClose={() => setStationOpen(false)} /> : null}
      {tripRef && !trainNumber && !onBoardTrip ? <SheetBackdrop onClose={() => setTripRef(null)} /> : null}
      {tripRef && !trainNumber && !onBoardTrip ? (
        <TrainSheet
          number=""
          trip={tripRef}
          onClose={() => setTripRef(null)}
          onOpenStation={(name, areaId) => {
            if (!areaId) return;
            setTripRef(null);
            setTab('trafik');
            setSelectedStop({ id: areaId, name });
            setRecentStops((list) => rememberStop(list, { id: areaId, name }));
            showBoard();
          }}
        />
      ) : null}
      {trainNumber && !onBoardTrip ? (
        <TrainSheet
          number={trainNumber}
          onClose={() => {
            setTrainNumber(null);
            setPickByte(false);
          }}
          pickByte={pickByte}
          onByteSaved={
            pickByte
              ? () => {
                  setTrainNumber(null);
                  setPickByte(false);
                }
              : undefined
          }
          offStation={myTrain?.number === trainNumber ? myTrain.off : undefined}
          onSetOff={(name) => {
            // Att välja avstigning sparar också tåget som Mitt tåg.
            const next = { ...myTrainFor(trainNumber), ...(name ? { off: name } : {}) };
            setMyTrain(next);
            storeMyTrain(next);
          }}
          saved={myTrain?.number === trainNumber}
          onToggleSaved={() => {
            const next = myTrain?.number === trainNumber ? null : myTrainFor(trainNumber);
            setMyTrain(next);
            storeMyTrain(next);
          }}
          onOpenStation={(name) => {
            // "Linköping C" (Trafikverket) heter "Linköping Centralstation" hos Trafiklab.
            const q = name.replace(/\s+C$/i, ' Centralstation');
            fetch(`/api/trafik?action=search&q=${encodeURIComponent(q)}`)
              .then((res) => res.json())
              .then((data) => {
                const stops: StopOption[] = Array.isArray(data.stops) ? data.stops : [];
                const hit = stops.find((st) => !st.modes || st.modes.includes('Tåg')) || stops[0];
                if (!hit) return;
                setTrainNumber(null);
                setTab('trafik');
                const station = groupedStop({ id: hit.id, name: hit.name });
                setSelectedStop(station);
                setRecentStops((list) => rememberStop(list, station));
                const stopRegion = regionForStop(hit.id);
                if (stopRegion !== 'all') setRegion(stopRegion);
                showBoard();
              })
              .catch(() => {});
          }}
        />
      ) : null}

      {stationOpen && !onBoardTrip && !trainNumber && !tripRef ? (
        <StationSheet
          stop={selectedStop}
          page={stationPage}
          neighbours={mergeStops(
            (stationPage?.near || [])
              .map((id) => stopIndex?.byId.get(id))
              .filter((n): n is NonNullable<typeof n> => Boolean(n) && !sameStation(n.id, selectedStop.id))
          )}
          coords={stopCoords || (stationPage ? { lat: stationPage.lat, lon: stationPage.lon } : null)}
          onSelectStop={selectStopFromSheet}
          onClose={() => setStationOpen(false)}
        />
      ) : null}

      {onBoardTrip ? (
        <OnBoardPanel
          trip={onBoardTrip}
          stopName={selectedStop.name}
          riderStatus={riderStatus}
          onRiderStatusChange={setRiderStatus}
          riderNote={riderNote}
          onRiderNoteChange={setRiderNote}
          shareMessage={onBoardMessage(onBoardTrip)}
          copied={copiedMsg}
          onShare={() => handleShareTrip(onBoardTrip)}
          onClose={() => {
            setOnBoardTrip(null);
            setRiderNote('');
            setCopiedMsg(false);
          }}
        />
      ) : null}

      <div style={tab === 'trafik' ? undefined : { display: 'none' }}>
      <div className={screen === 'home' ? 'layout layout-home' : 'layout'}>
      <div className="layout-side">
      {tripCardInSide ? tripCard : cardInSide ? autoCard : null}
      {/* Dator: plats för Nästa-kortet medan tavlan hämtas, så att sökpanelen inte knuffas ned (layoutskift). */}
      {screen === 'board' && tab === 'trafik' && !skylt && direction === 'departures' && (!restored || loading) && !autoCard && !tripCard ? (
        <div className="side-card-slot" aria-hidden="true" />
      ) : null}
      {!skylt && (controlsOpen || (wide && screen === 'board')) ? (
        <SearchPanel
          region={region}
          currentRegion={currentRegionObj}
          onRegionChange={handleRegionChange}
          selectedStop={hasStop ? selectedStop : { id: '', name: '' }}
          onQuickStopSelect={(stop) => {
            setSelectedStop(stop);
            setStationQuery('');
            setSuggestions([]);
            showBoard();
          }}
          onClose={restored && !wide ? () => setControlsOpen(false) : undefined}
          stationQuery={stationQuery}
          onStationQueryChange={setStationQuery}
          searchingStops={searchingStops}
          suggestions={suggestions}
          recentStops={recentStops}
          onOpenTrain={(n) => {
            setStationQuery('');
            setSuggestions([]);
            setStationOpen(false);
            setTrainNumber(n);
          }}
          onOpenFlights={() => {
            track('funktion', 0, 'flyg');
            changeTab('flyg');
          }}
          onOpenAirport={(iata) => {
            setFlightAirport(iata);
            setStationQuery('');
            setSuggestions([]);
            changeTab('flyg');
          }}
          onSuggestionSelect={(picked) => {
            // Sökförslagen är redan ihopslagna; närmaste hållplatserna kommer också hit.
            const stop = groupedStop(picked);
            setSelectedStop({ id: stop.id, name: stop.name, ...(stop.shortName ? { shortName: stop.shortName } : {}) });
            setRecentStops((list) => rememberStop(list, stop));
            // Behåll vald region (och dess snabbval) om hållplatsen inte hör till en annan region.
            const stopRegion = regionForStop(stop.id);
            if (stopRegion !== 'all') setRegion(stopRegion);
            setStationQuery('');
            setSuggestions([]);
            showBoard();
          }}
          filterText={filterText}
          onFilterTextChange={setFilterText}
        />
      ) : null}
      </div>

      <div className="layout-board">
      {tab === 'trafik' ? journeyCardsBrief : null}
      {tab === 'trafik' && screen === 'home' ? (
        <Home
          stops={homeList}
          onForget={(id) => {
            // Ta bort helt: besöken, stjärnan och senast sökta, så att Hem inte skvallrar.
            if (id) forgetStop(id);
            else forgetAllVisits();
            setRecentStops((list) => forgetRecent(list, id || undefined));
            const next = id ? favorites.filter((f) => f.id !== id) : favorites;
            if (next.length !== favorites.length) {
              setFavorites(next);
              storeFavorites(next);
            }
            setHomeList(homeStops(next, Date.now()));
          }}
          ready={restored}
          now={now}
          onOpenStop={openStopFromHome}
          onOpenTrain={(n) => {
            setStationOpen(false);
            setTripRef(null);
            setTrainNumber(n);
          }}
          onOpenAirport={(iata) => {
            setFlightAirport(iata);
            changeTab('flyg');
          }}
          onStartAt={setStartAt}
          onNearby={setNearbyStops}
          onPin={(stop) => {
            // Ja på "Lägg den överst?": stjärnmärkt och först, så att den syns på Hem även med fler stjärnor.
            if (favorites.some((f) => f.id === stop.id)) return;
            const next = [stop, ...favorites].slice(0, MAX_FAVORITES);
            setFavorites(next);
            storeFavorites(next);
          }}
          onGoal={(text, place) => {
            // Vart ska du? från Hem: till Min resa med målet ifyllt, och sök direkt.
            setGoal(text);
            setGoalPlace(place || null);
            setSuggestOpen(false);
            changeTab('resa');
            window.scrollTo({ top: 0 });
            setTimeout(() => document.getElementById('sok-resa')?.click(), 120);
          }}
        />
      ) : (
        <>
      {tab === 'trafik' ? (
        <button type="button" onClick={goHome} className="back-home">
          {/* Bara på dator (dold i mobilen, där fliken Avgångar gör samma sak). Inte "Avgångar" igen. */}
          <span aria-hidden="true">←</span> {t('Start', 'Home')}
        </button>
      ) : null}

      {!hasStop ? (
        <section
          id="avgangstavla"
          style={{
            padding: '20px',
            borderRadius: 'var(--radius-card)',
            border: `1px solid ${colors.border}`,
            backgroundColor: colors.surface,
            marginBottom: '18px',
          }}
        >
          <h1 style={{ fontSize: 'var(--fs-5)', fontWeight: 800, margin: '0 0 6px' }}>{t('Välj en hållplats', 'Choose a stop')}</h1>
          <p style={{ margin: 0, fontSize: 'var(--fs-3)', lineHeight: 1.5, color: colors.textDim }}>
            {t(
              'Sök på en station, en hållplats eller ett tågnummer, välj ett snabbval eller tryck på',
              'Search for a station, a stop or a train number, pick a shortcut or tap'
            )}{' '}
            <strong style={{ color: colors.text }}>{t('Nära mig', 'Near me')}</strong>.
          </p>
        </section>
      ) : null}
      <div hidden={!hasStop}>
      <DepartureBoard
        onHome={tab === 'trafik' ? goHome : undefined}
        // Din avgång under hållplatsens namn, inte ovanför: då syns var kortet gäller (dream team 29 nov).
        afterTitle={tab === 'trafik' && !cardInSide && hasStop ? autoCard : null}
        // Samma kompakta rubrik med sparad resa som med Din avgång, så att sidan inte hoppar när man sparar (N14).
        focusId={tab === 'trafik' ? focusDepartureId : null}
        compactTitle={tab === 'trafik' && Boolean(autoTrip || (myTrip && !planned && myTrip.stopId === selectedStop.id))}
        isFavorite={isFavorite}
        favoritesFull={!isFavorite && favorites.length >= MAX_FAVORITES}
        onToggleFavorite={() => {
          const next = toggleFavorite(favorites, selectedStop);
          setFavorites(next);
          storeFavorites(next);
        }}
        stopName={selectedStop.name}
        onTripHere={
          tab === 'trafik' && searchedStopId === selectedStop.id
            ? () => {
                // Samma väg som "Resa hit" i sökförslagen: Min resa med hållplatsen som mål.
                track('funktion', 0, 'tavla_resa_hit');
                setGoal(selectedStop.name);
                setGoalPlace({ kind: 'stop', name: selectedStop.name, id: selectedStop.id });
                setSuggestOpen(false);
                changeTab('resa');
                window.scrollTo({ top: 0 });
                setTimeout(() => document.getElementById('sok-resa')?.click(), 120);
              }
            : undefined
        }
        onShowTrain={(n) => {
          setStationOpen(false);
          setTripRef(null);
          setTrainNumber(n);
        }}
        onShowTrip={(tr) => {
          setStationOpen(false);
          setTrainNumber(null);
          setTripRef(tr);
        }}
        filterText={filterText}
        onClearFilter={() => setFilterText('')}
        onOpenStation={() => {
          setTrainNumber(null);
          setTripRef(null);
          setStationOpen(true);
          if (!stopIndex) loadStopIndex().then((index) => index && setStopIndex(index));
        }}
        onShare={async () => {
          const result = await shareLink({
            title: `${selectedStop.name} – ${t('avgångar i realtid', 'real-time departures')}`,
            url: boardShareUrl(selectedStop, stationPage),
          });
          if (result === 'shared' || result === 'copied') track('funktion', 0, 'dela_tavla');
          return result;
        }}
        onShareDeparture={async (item) => {
          const result = await shareLink({
            title: `${selectedStop.name} – ${t('avgångar i realtid', 'real-time departures')}`,
            text: departureShareText(item, selectedStop.name, lang),
            url: boardShareUrl(selectedStop, stationPage),
          });
          if (result === 'shared' || result === 'copied') track('funktion', 0, 'dela_avgang');
          return result;
        }}
        direction={direction}
        onDirectionChange={setDirection}
        modes={boardModes}
        mode={mode}
        onModeChange={setMode}
        departures={filtered}
        hiddenByMode={
          mode === 'all'
            ? 0
            : departures.filter((d) => !modeMatches(d, mode) && (d.pending || (parseLocal(d.expectedAt) ?? 0) >= now - DEPARTED_GRACE_MS)).length
        }
        disruptions={disruptions}
        loading={loading}
        errorMsg={errorMsg}
        onRetry={() => setRetryTick((n) => n + 1)}
        updatedAt={updatedAt}
        offline={offline}
        view={viewChosen ? view : 'list'}
        walk={walk}
        stopCoords={stopCoords}
        onRowOpen={(item) => {
          if (direction === 'departures') recordOpen(selectedStop.id, item);
        }}
        onViewChange={(next) => {
          setView(next);
          setViewChosen(true);
          try {
            window.localStorage.setItem(VIEW_KEY, next);
          } catch {
            // Valet gäller då bara tills sidan laddas om.
          }
        }}
        now={now}
        source={source}
        timetableEmpty={timetableEmpty}
        selectedTripId={onBoardTrip ? onBoardTrip.id : null}
        onSelectOnBoard={handleSelectOnBoard}
        myTrip={direction === 'departures' ? myTrip : null}
        stopId={selectedStop.id}
        onToggleMyTrip={(item) => {
          const current = myTrip && myTrip.stopId === selectedStop.id && tripFrom(item, '', '').key === myTrip.key;
          const next = current ? null : tripFrom(item, selectedStop.id, selectedStop.name);
          setMyTrip(next);
          storeMyTrip(next);
          if (next) {
            track('funktion', 0, 'min_resa');
            track('nyckel', 0, 'spara_resa');
          }
        }}
      />
      </div>
        </>
      )}

      </div>
      </div>

      {/* Hemskärmsraden även under tavlan: den som kommer via en hållplatssida eller en delad
          länk ser aldrig Hem. Visas från andra besöksdagen, samma regler som på Hem. */}
      {skylt || tab !== 'trafik' || screen !== 'board' || !hasStop ? null : (
        <div style={{ marginTop: '22px' }}>
          <InstallApp where="tavla" />
        </div>
      )}
      {/* Texten om hållplatsen följer tavlan: byter man hållplats på en hållplatssida visas
          den nya hållplatsens text (eller ingen, om den saknar egen sida). */}
      {skylt || initialAirport || (tab === 'trafik' && screen === 'home') ? null : page && stationPage?.id === page.id ? (
        intro
      ) : page && stationPage && stopIndex ? (
        <StopAbout stop={stationPage} pages={stopIndex.list} />
      ) : null}
      {skylt ? null : <FeedbackBox tab={tab} />}
      {skylt ? null : <AboutSection />}
      </div>
      </div>
      </main>

      <KeyboardShortcuts
        onTab={(i) => changeTab((['trafik', 'resa', 'flyg'] as const)[i - 1])}
        onSearch={() => {
          const find = () => (document.getElementById('sok-hallplats') || document.getElementById('sok-allt')) as HTMLInputElement | null;
          const field = find();
          if (field) {
            field.focus();
            return;
          }
          changeTab('trafik');
          setControlsOpen(true);
          setTimeout(() => find()?.focus(), 80);
        }}
        onSave={
          screen === 'board' && hasStop && tab === 'trafik'
            ? () => {
                const next = toggleFavorite(favorites, selectedStop);
                setFavorites(next);
                storeFavorites(next);
              }
            : undefined
        }
      />

      <InfoFooter
        activeTab={activeInfoTab}
        onTabChange={setActiveInfoTab}
        onChangeAnalyticsChoice={changeAnalyticsChoice}
      />

      {consentAsked ? (
        <ConsentBanner
          onAccept={acceptAnalytics}
          onDecline={declineAnalytics}
          onReadMore={() => {
            setActiveInfoTab('privacy');
          }}
        />
      ) : null}
    </div>
  );
}
