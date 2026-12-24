import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Icon, { StarIcon } from './Icon';
import type { BoardDirection, BoardSource, Departure, Disruption, TransportMode } from '../lib/types';
import type { ShareResult } from '../lib/share';
import DepartureRow from './DepartureRow';
import LineGroupRow from './LineGroupRow';
import DisruptionBox from './DisruptionBox';
import WalkBar from './WalkBar';
import FindTrip from './FindTrip';
import { stockholmHour } from '../lib/sweTime.mjs';
import FerryConditions from './FerryConditions';
import FallbackRow from './FallbackRow';
import WaitTrivia from './WaitTrivia';
import NightAnswer from './NightAnswer';
import { flyStar } from '../lib/flyStar';
import { BYTE_MARGIN_EVENT, byteRowText, currentByteMargin, type ByteMargin } from '../lib/byte';
import { sameAsBoard } from '../lib/nextPick.mjs';
import { usePunctuality } from '../lib/usePunctuality';
import { clockFor, isAlarmDelay } from '../lib/lineFormat';
import ModeFilter from './ModeFilter';
import { sparseBoard } from '../lib/mobility.mjs';
import type { Walk } from '../lib/useWalk';
import { platformMinutes, walkVerdict } from '../lib/walk.mjs';
import { parseLocal } from '../lib/lineFormat';
import { groupKey } from '../lib/lineFormat';
import { alternativeFor } from '../lib/alternative.mjs';
import { colors, emptyState } from './styles';
import { isMyTrip, type MyTrip } from '../lib/myTrip';
import { useLang } from '../lib/i18n';

type Props = {
  stopName: string;
  /** Nästa-kortet står ovanför: mindre rubrik, så att tavlan börjar högre upp. */
  compactTitle?: boolean;
  /** Avgången som Nästa-kortet visar: gångbeskedet på tavlan gäller samma avgång. */
  focusId?: string | null;
  direction: BoardDirection;
  /** Tillbaka till Start (pilen i överraden på mobil). */
  onHome?: () => void;
  onDirectionChange: (direction: BoardDirection) => void;
  /** Trafikslagen som går från hållplatsen (svenska etiketter), och det valda. */
  modes: { key: TransportMode; label: string }[];
  mode: TransportMode;
  onModeChange: (mode: TransportMode) => void;
  /** Avgångar som döljs av valt trafikslag (sparat från förra gången). */
  hiddenByMode?: number;
  departures: Departure[];
  disruptions: Disruption[];
  loading: boolean;
  errorMsg: string | null;
  /** Hämta tavlan igen nu (knappen i felrutan). */
  onRetry?: () => void;
  updatedAt: Date | null;
  /** Ingen uppkoppling: tavlan är den som service workern sparade senast. */
  offline: boolean;
  now: number;
  source: BoardSource;
  /** Också tidtabellen är tom de närmaste timmarna: inget fel, sista avgången har gått. */
  timetableEmpty?: boolean;
  selectedTripId: string | null;
  onSelectOnBoard: (item: Departure) => void;
  /** Sparad "Min resa" (bara vid avgångar), hållplatsen som visas och växlingen. */
  myTrip: MyTrip | null;
  stopId: string;
  onToggleMyTrip: (item: Departure) => void;
  isFavorite: boolean;
  /** Listan är full och hållplatsen är inte sparad: knappen förklarar i stället för att spara. */
  favoritesFull: boolean;
  onToggleFavorite: () => void;
  /** Öppnar bladet "Om stationen". */
  onOpenStation: () => void;
  /** Satt när tavlan öppnades från sökfältet: säger "Avgångar härifrån" och erbjuder resan dit. */
  onTripHere?: () => void;
  /** Dela tavlan (telefonens delningsmeny, annars kopieras länken). */
  onShare?: () => Promise<ShareResult>;
  /** Visas direkt under hållplatsens namn (Din avgång i mobilen), så att man ser var kortet gäller. */
  afterTitle?: React.ReactNode;
  /** Dela en avgång i en utfälld rad: "Buss 4 mot Radiohuset går 08:16 från Slussen." */
  onShareDeparture?: (item: Departure) => Promise<ShareResult>;
  /** Öppnar ett tågs hela resa. */
  onShowTrain: (trainNumber: string) => void;
  onShowTrip: (trip: { id: string; date: string }) => void;
  /** Filtret i sökpanelen, så att en tom tavla kan säga varför. */
  filterText: string;
  onClearFilter: () => void;
  view: BoardView;
  onViewChange: (view: BoardView) => void;
  /** En rad fälldes ut (för "Brukar du ta …?"). */
  onRowOpen?: (item: Departure) => void;
  /** Gångtiden till hållplatsen (App äger den, så att Din avgång också kan säga Gå nu). */
  walk: Walk;
  /** Hållplatsens läge från tavlans svar, för raden "Annat sätt härifrån". */
  stopCoords: { lat: number; lon: number } | null;
};

export type BoardView = 'list' | 'lines';

/** Så många rader visas först; "Visa fler" lägger till lika många till. */
const PAGE_SIZE = 20;

const STALE_AFTER_MS = 2 * 60_000;
/** "När du väntar" visas när nästa avgång dröjer mer än så här många minuter. */
const WAIT_TRIVIA_AFTER_MIN = 15;
/** Platshållare medan tavlan hämtas, ungefär en skärm. */
const SKELETON_ROWS = 8;

/**
 * Tavlans lista. På bred skärm läggs raderna i två kolumner (globals.css, .board-list):
 * först nedåt i vänster kolumn, sedan höger, så att tidsordningen behålls.
 */
function listStyle(count: number): React.CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    // En lista med linjer emellan, inga rutor: bara en linje överst.
    borderTop: `1px solid ${colors.text}`,
    overflow: 'hidden',
    margin: 0,
    padding: 0,
  };
}

const iconButton = {
  flexShrink: 0,
  width: '44px',
  height: '44px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 0,
  borderRadius: 'var(--radius-control)',
  // Ikonknapp utan ram: bara ikonen och 44 px yta. Ramar är för fält och sekundära knappar.
  border: 'none',
  backgroundColor: 'transparent',
  color: colors.text,
  cursor: 'pointer',
} as const;

const menuItem = {
  display: 'block',
  width: '100%',
  minHeight: '44px',
  padding: '0 12px',
  border: 'none',
  borderRadius: 'var(--radius-control)',
  background: 'none',
  color: colors.text,
  fontFamily: 'inherit',
  fontSize: 'var(--fs-3)',
  fontWeight: 700,
  textAlign: 'left',
  cursor: 'pointer',
} as const;

const chipOff = {
  minHeight: '44px',
  marginLeft: '4px',
  padding: '0 10px',
  borderRadius: 'var(--radius-control)',
  border: `1px solid ${colors.borderStrong}`,
  backgroundColor: 'transparent',
  color: colors.text,
  fontFamily: 'inherit',
  fontSize: 'var(--fs-1)',
  fontWeight: 700,
  cursor: 'pointer',
} as const;

const emptyButton = {
  minHeight: '44px',
  padding: '0 14px',
  borderRadius: 'var(--radius-control)',
  border: `1px solid ${colors.borderStrong}`,
  backgroundColor: colors.surface,
  color: colors.text,
  fontSize: 'var(--fs-2)',
  fontWeight: 700,
  cursor: 'pointer',
} as const;

export default function DepartureBoard({
  onHome,
  stopName,
  compactTitle = false,
  focusId = null,
  direction,
  onDirectionChange,
  modes,
  mode,
  onModeChange,
  hiddenByMode = 0,
  departures,
  disruptions,
  loading,
  errorMsg,
  onRetry,
  updatedAt,
  offline,
  now,
  source,
  timetableEmpty = false,
  selectedTripId,
  onSelectOnBoard,
  myTrip,
  stopId,
  onToggleMyTrip,
  isFavorite,
  favoritesFull,
  onToggleFavorite,
  onOpenStation,
  onTripHere,
  onShare,
  afterTitle,
  onShareDeparture,
  onShowTrain,
  onShowTrip,
  filterText,
  onClearFilter,
  view,
  onViewChange,
  onRowOpen,
  walk,
  stopCoords,
}: Props) {
  const { lang, t } = useLang();
  const walkMin = direction === 'departures' && walk.state.kind === 'ready' ? walk.state.minutes : null;
  // Vilka avgångar man inte hinner till med gångtiden: de tonas ned, så att gränsen syns (N3).
  const unreachable = useMemo(() => {
    const set = new Set<string>();
    if (walkMin === null) return set;
    for (const d of departures) {
      const expected = parseLocal(d.expectedAt);
      if (d.status === 'cancelled' || d.pending || expected === null) continue;
      const minutesLeft = Math.floor((expected - now) / 60000);
      if (walkVerdict(minutesLeft, walkMin, platformMinutes(d.transportMode)).kind === 'missed') set.add(d.id);
    }
    return set;
  }, [departures, walkMin, now]);
  // Gångbeskedet visas på en enda rad: den avgång Nästa-kortet visar, så att "Gå nu" aldrig gäller
  // två avgångar samtidigt (N3). Utan kort: den första avgången man hinner till.
  const walkTargetId = useMemo(() => {
    if (walkMin === null) return null;
    if (focusId) return departures.some((d) => d.id === focusId) ? focusId : null;
    const hit = departures.find((d) => !unreachable.has(d.id) && d.status !== 'cancelled' && !d.pending && parseLocal(d.expectedAt) !== null);
    return hit ? hit.id : null;
  }, [departures, walkMin, unreachable, focusId]);
  const [limit, setLimit] = useState(PAGE_SIZE);
  // Bara en utfälld rad åt gången: att öppna en fäller ihop den andra (Nils 28 nov).
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  // Var den tryckta raden låg på skärmen före bytet, så att den står kvar när raden ovanför fälls ihop.
  const rowAnchor = useRef<{ el: HTMLElement; top: number } | null>(null);
  const toggleRow = (item: Departure, button: HTMLButtonElement) => {
    rowAnchor.current = { el: button, top: button.getBoundingClientRect().top };
    setOpenRowId((id) => (id === item.id ? null : item.id));
  };
  useLayoutEffect(() => {
    const a = rowAnchor.current;
    rowAnchor.current = null;
    if (!a || !a.el.isConnected) return;
    const shift = a.el.getBoundingClientRect().top - a.top;
    if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: 'instant' as ScrollBehavior });
  }, [openRowId]);
  // Byter man hållplats eller riktning är ingen rad öppen.
  useEffect(() => setOpenRowId(null), [stopId, direction]);
  // Menyn med det man gör ibland: ankomster, per linje, stationen.
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareNote, setShareNote] = useState<'' | 'copied' | 'failed'>('');
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  // Inställda avgångar: nästa som tar en dit i stället.
  const alternatives = useMemo(() => {
    const map = new Map<string, Departure>();
    for (const d of departures) {
      if (d.status !== 'cancelled') continue;
      const alt = alternativeFor(d, departures);
      if (alt) map.set(d.id, alt);
    }
    return map;
  }, [departures]);
  // Ny hållplats, riktning eller vy: börja om från de första raderna.
  useEffect(() => setLimit(PAGE_SIZE), [stopName, direction, view]);

  const groups = useMemo(() => {
    const map = new Map<string, Departure[]>();
    for (const d of departures) {
      const key = groupKey(d);
      const list = map.get(key);
      if (list) list.push(d);
      else map.set(key, [d]);
    }
    return Array.from(map.values());
  }, [departures]);
  const total = view === 'lines' ? groups.length : departures.length;

  // Skärmläsare: säg bara det som ändrats ("2 försenade"), inte hela tavlan varje minut.
  const [announcement, setAnnouncement] = useState('');
  const lastSummary = useRef('');
  useEffect(() => {
    let summary = '';
    if (errorMsg) summary = `${t('Fel', 'Error')}: ${errorMsg}`;
    else if (offline) summary = t('Ingen uppkoppling. Visar senast sparade tavla.', 'No connection. Showing the last saved board.');
    else if (!loading && updatedAt) {
      // Samma gräns som på skärmen: en minut sen är inte "försenad" (N13).
      const delayed = departures.filter((d) => isAlarmDelay(d)).length;
      const cancelled = departures.filter((d) => d.status === 'cancelled').length;
      const parts = [
        delayed ? `${delayed} ${delayed === 1 ? t('försenad', 'delayed') : t('försenade', 'delayed')}` : '',
        cancelled ? `${cancelled} ${cancelled === 1 ? t('inställd', 'cancelled') : t('inställda', 'cancelled')}` : '',
      ].filter(Boolean);
      // Tom tavla är inte "inga förseningar": då vet vi inget om trafikläget (ChatGPT-panelerna, fynd 3).
      summary = departures.length === 0
        ? `${stopName}: ${t('inga avgångar visas, trafikläget är okänt', 'no departures shown, traffic status unknown')}.`
        : `${stopName}: ${parts.length ? parts.join(', ') : t('inga förseningar', 'no delays')}.`;
    }
    if (summary && summary !== lastSummary.current) {
      lastSummary.current = summary;
      setAnnouncement(summary);
    }
  }, [departures, errorMsg, offline, loading, updatedAt, stopName, lang]);
  const hidden = Math.max(0, total - limit);


  const updatedLabel = updatedAt
    ? updatedAt.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' })
    : '';
  // Data äldre än så här räknas som inaktuell och visas som en varning.
  const stale = updatedAt ? now - updatedAt.getTime() > STALE_AFTER_MS : false;
  // Hur gammal den visade tavlan är, i hela minuter (minst 1).
  const ageMin = updatedAt ? Math.max(1, Math.floor((now - updatedAt.getTime()) / 60000)) : 0;
  const limited = source === 'resrobot';
  const [showSource, setShowSource] = useState(false);

  // Bytet räknas på raden (Vägen till 10, idé 18): på bytesstationen visar anslutningen marginalen.
  const [byteMargin, setByteMargin] = useState<ByteMargin | null>(null);
  useEffect(() => {
    const sync = () => setByteMargin(currentByteMargin());
    sync();
    window.addEventListener(BYTE_MARGIN_EVENT, sync);
    return () => window.removeEventListener(BYTE_MARGIN_EVENT, sync);
  }, []);
  const byteHere =
    byteMargin && direction === 'departures' && (sameAsBoard(byteMargin.station, stopName) || sameAsBoard(stopName, byteMargin.station))
      ? byteMargin
      : null;
  // Brukar vara sen: vår egen förseningshistorik för hållplatsen vid den här timmen (idé 12).
  const usuallyLate = usePunctuality(stopId, now, direction === 'departures', lang);
  const byteNoteFor = (item: Departure) =>
    byteHere && item.line === byteHere.line && item.scheduledTime === byteHere.scheduledTime ? byteRowText(byteHere, lang) : null;

  // Glest just nu (nästa avgång om mer än 20 min, eller inga alls): visa taxi och lånecykel.
  // Bara för avgångar, utan filter och när tavlan är färsk, så att vanliga tavlor står lugna.
  const sparse =
    direction === 'departures' && !loading && !errorMsg && !stale && !offline && updatedAt && !filterText.trim()
      ? sparseBoard(departures, now, parseLocal)
      : null;
  // Glest men under taxigränsen, eller över den: "När du väntar" efter 15 minuter.
  const waiting =
    direction === 'departures' && !loading && !errorMsg && !stale && !offline && updatedAt && !filterText.trim()
      ? sparseBoard(departures, now, parseLocal, WAIT_TRIVIA_AFTER_MIN)
      : null;
  // Helt tom tavla dagtid betyder oftast att en källa svarar fel, inte att inget går. Då
  // föreslås ingen taxi, utan tavlan säger att datan kan saknas (UX-revisionen, fynd 8).
  const hourNow = stockholmHour(now);
  const daytimeEmpty = departures.length === 0 && hourNow >= 5 && hourNow < 23 && !timetableEmpty;
  const showTaxi = sparse && !(sparse.kind === 'none' && daytimeEmpty);
  const fallback =
    showTaxi || waiting?.kind === 'wait' ? (
      <>
        {showTaxi && sparse ? <FallbackRow stopId={stopId} stopName={stopName} coords={stopCoords} sparse={sparse} /> : null}
        {waiting?.kind === 'wait' ? (
          <WaitTrivia stopName={stopName} coords={stopCoords} onOpen={onOpenStation} first={!sparse} />
        ) : null}
      </>
    ) : null;

  // Störningarna för valt trafikslag. De står som en länk i överraden, inte som en egen rad.
  const shownDisruptions = errorMsg
    ? []
    : mode === 'all'
    ? disruptions
    : // Okänt slag (Väder, Närtrafik, "6") visas alltid; Trafikverkets "Tåg" gäller också pendeln
      // (signalfel Stockholm C–Odenplan). Veckosvepet 14 dec: filtret gömde dem.
      disruptions.filter(
        (d) =>
          d.lines.length === 0 ||
          d.lines.some((l) => {
            const m = lineMode(l);
            return m === null || m === mode || (m === 'train' && mode === 'commuter' && /^tåg$/i.test(l.trim()));
          })
      );
  const hasDisruption = shownDisruptions.length > 0;

  return (
    <section id="avgangstavla" style={{ marginBottom: '36px', scrollMarginTop: '12px' }}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '6px',
          flexWrap: 'wrap',
          gap: '4px 8px',
        }}
      >
        {/* En rad överst: vad tavlan visar och när den uppdaterades, och de två verktygen till höger.
            Öppnade tar verktygen hela bredden. Så får tavlan plats högre upp på skärmen. */}
        <div className={walkMin !== null ? 'board-tools walk-on' : 'board-tools'} style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', columnGap: '2px', rowGap: '6px', flexWrap: 'wrap', marginBottom: '-6px' }}>
          <span
            style={{
              marginRight: hasDisruption ? 0 : 'auto',
              display: 'inline-flex',
              alignItems: 'baseline',
              flexWrap: 'wrap',
              gap: '0 6px',
              fontFamily: 'var(--font-display)',
              fontStretch: 'var(--stretch-wide)',
              fontSize: 'var(--fs-1)',
              fontWeight: 700,
              letterSpacing: '0.01em',
              color: colors.textDim,
            }}
          >
            {/* Med en störning i mobilen räcker klockslaget: fliken säger redan Avgångar. */}
            <span className={hasDisruption && direction !== 'arrivals' ? 'eyebrow-word' : undefined}>
              {direction === 'arrivals' ? t('Ankomster', 'Arrivals') : t('Avgångar', 'Departures')}
            </span>
            {updatedAt && !stale && !offline ? (
              <span style={{ color: limited ? colors.amber : colors.textDim, letterSpacing: '0.04em' }}>
                <span className={hasDisruption && direction !== 'arrivals' ? 'eyebrow-word' : undefined}>· </span>
                {limited ? (
                  t('Begränsad realtid', 'Limited real-time')
                ) : (
                  // Klockslaget lyser kort i rosé när färsk data har kommit (Vägen till 10, idé 4).
                  // Ett tryck på klockslaget visar varifrån tiderna kommer och när de hämtades (del 2, idé 14).
                  <button
                    type="button"
                    className="source-toggle"
                    aria-expanded={showSource}
                    aria-label={t(`Uppdaterad ${updatedLabel}. Visa källa`, `Updated ${updatedLabel}. Show source`)}
                    onClick={() => setShowSource((v) => !v)}
                  >
                    <span key={updatedAt.getTime()} className="fresh-flash" style={{ padding: '0 2px', margin: '0 -2px' }}>
                      {updatedLabel}
                    </span>
                  </button>
                )}
              </span>
            ) : null}
            {showSource && updatedAt ? (
              <span role="status" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400, fontFamily: 'var(--font-text)', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                {source === 'resrobot' ? t('Resrobot, tidtabell', 'Resrobot, timetable') : t('Trafiklab och Trafikverket, realtid', 'Trafiklab and Trafikverket, real time')}
                {' · '}
                {t('hämtad', 'fetched')}{' '}
                {updatedAt.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Stockholm' })}
              </span>
            ) : null}
            {view === 'lines' ? (
              <button
                type="button"
                onClick={() => onViewChange('list')}
                aria-label={t('Per linje är på. Visa som lista', 'By line is on. Show as a list')}
                style={{ ...chipOff, textTransform: 'none', letterSpacing: 0, fontFamily: 'var(--font-text)' }}
              >
                {t('Per linje', 'By line')} ✕
              </button>
            ) : null}
          </span>
          {hasDisruption ? (
            <DisruptionBox disruptions={shownDisruptions} inline place={stopName} />
          ) : null}
          {hasDisruption ? <span aria-hidden="true" style={{ marginRight: 'auto' }} /> : null}
          {direction === 'departures' && !errorMsg ? (
            <>
              <WalkBar
                stopName={stopName}
                state={walk.state}
                pace={walk.pace}
                onTurnOn={walk.turnOn}
                onTurnOff={walk.turnOff}
                onPace={walk.setPace}
              />
              <FindTrip stop={{ id: stopId, name: stopName }} mode={mode} onShowTrain={onShowTrain} onShowTrip={onShowTrip} />
            </>
          ) : null}
        </div>
        <div style={{ flexBasis: '100%', display: 'flex', alignItems: 'flex-end', gap: '6px' }}>
          {onHome ? (
            // Mobil: en synlig väg tillbaka till Start, före hållplatsens namn (granskningen 29 nov, punkt 16).
            <button type="button" onClick={onHome} className="back-home-mobile" aria-label={t('Till Start', 'Back to Home')}>
              <span aria-hidden="true">←</span>
            </button>
          ) : null}
          <div style={{ flex: '1 1 auto', minWidth: 0 }}>
            <h1 className={compactTitle ? 'board-title-compact' : undefined} style={{ fontSize: stopName.length > 16 ? 'var(--fs-title-long)' : 'var(--fs-title)', fontWeight: 800, fontStretch: 'var(--stretch-head)', lineHeight: 1, letterSpacing: '-0.015em', margin: 0, color: colors.text, overflowWrap: 'break-word', hyphens: 'manual' }}>
              {/* Ord med bindestreck (T-Centralen) bryts aldrig vid strecket, bara mellan orden. */}
              {stopName.split(' ').map((word, i) => (
                <React.Fragment key={i}>
                  {i > 0 ? ' ' : null}
                  {word.includes('-') ? <span style={{ whiteSpace: 'nowrap' }}>{word}</span> : word}
                </React.Fragment>
              ))}
            </h1>
            {onTripHere && direction === 'departures' ? (
              // Den som sökte en plats kan ha velat dit. Säg vad tavlan är, och ge vägen dit.
              <p style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 12px', margin: '8px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                <span>{t('Avgångar härifrån.', 'Departures from here.')}</span>
                <button
                  type="button"
                  className="tap-44"
                  onClick={onTripHere}
                  style={{ border: 'none', background: 'none', padding: 0, color: colors.text, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer', font: 'inherit' }}
                >
                  {t('Ska du hit? Resa hit →', 'Going here? Plan a trip →')}
                </button>
              </p>
            ) : null}
          </div>
          <button
            type="button"
            aria-pressed={isFavorite}
            aria-label={
              isFavorite
                ? t(`${stopName} är sparad`, `${stopName} is saved`)
                : favoritesFull
                ? t('Listan är full', 'The list is full')
                : t(`Spara ${stopName}`, `Save ${stopName}`)
            }
            disabled={favoritesFull}
            title={
              favoritesFull
                ? t('Du kan spara högst 8 hållplatser. Ta bort en först.', 'You can save at most 8 stops. Remove one first.')
                : isFavorite
                ? t('Sparad', 'Saved')
                : t('Spara', 'Save')
            }
            onClick={(e) => {
              // Stjärnan flyger till Avgångar, där Sparade ligger (Vägen till 10, idé 11).
              if (!isFavorite && !favoritesFull) flyStar(e.currentTarget);
              onToggleFavorite();
            }}
            style={{ ...iconButton, cursor: favoritesFull ? 'not-allowed' : 'pointer', opacity: favoritesFull ? 0.6 : 1 }}
          >
            <span aria-hidden="true" style={{ display: 'inline-flex', lineHeight: 1, color: colors.brand }}>
              <StarIcon filled={isFavorite} size={22} />
            </span>
          </button>
          {onShare ? (
            // Dela syns direkt bredvid Spara: en länk i gruppchatten är hur appen sprids (tillväxtplanen, ändring 1).
            <button
              type="button"
              aria-label={t(`Dela ${stopName}`, `Share ${stopName}`)}
              title={t('Dela', 'Share')}
              onClick={async () => {
                const result = await onShare();
                if (result === 'copied' || result === 'failed') {
                  setShareNote(result);
                  window.setTimeout(() => setShareNote(''), 4000);
                }
              }}
              style={iconButton}
            >
              <Icon name="share" size={20} />
            </button>
          ) : null}
          <div ref={menuRef} style={{ position: 'relative', flexShrink: 0 }}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={t('Mer', 'More')}
              title={t('Ankomster, per linje, stationen', 'Arrivals, by line, station')}
              onClick={() => setMenuOpen((v) => !v)}
              style={iconButton}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="1.9" />
                <circle cx="12" cy="12" r="1.9" />
                <circle cx="19" cy="12" r="1.9" />
              </svg>
            </button>
            {menuOpen ? (
              <div
                role="menu"
                aria-label={t('Mer', 'More')}
                // En meny lyder piltangenter: första valet får fokus, upp och ned flyttar.
                ref={(el) => {
                  if (el && !el.contains(document.activeElement)) (el.querySelector('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]') as HTMLElement | null)?.focus();
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
                  e.preventDefault();
                  const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]'));
                  const at = items.indexOf(document.activeElement as HTMLElement);
                  items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
                }}
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 'calc(100% + 6px)',
                  zIndex: 30,
                  minWidth: '13rem',
                  padding: '4px',
                  borderRadius: 'var(--radius-card)',
                  border: `1px solid ${colors.borderStrong}`,
                  backgroundColor: colors.surface,
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)',
                }}
              >
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={direction === 'arrivals'}
                  onClick={() => {
                    onDirectionChange(direction === 'arrivals' ? 'departures' : 'arrivals');
                    setMenuOpen(false);
                  }}
                  style={menuItem}
                >
                  {direction === 'arrivals' ? t('Visa avgångar', 'Show departures') : t('Visa ankomster', 'Show arrivals')}
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={view === 'lines'}
                  onClick={() => {
                    onViewChange(view === 'lines' ? 'list' : 'lines');
                    setMenuOpen(false);
                  }}
                  style={menuItem}
                >
                  {view === 'lines' ? t('Visa som lista', 'Show as a list') : t('Per linje och riktning', 'By line and direction')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenStation();
                  }}
                  style={menuItem}
                >
                  {t('Om stationen', 'About the station')}
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {afterTitle ? <div className="board-after-title" style={{ flexBasis: '100%', minWidth: 0, marginTop: '12px' }}>{afterTitle}</div> : null}
        <p role="status" aria-live="polite" style={{ flexBasis: '100%', margin: shareNote ? '2px 0 0' : 0, fontSize: 'var(--fs-2)', color: colors.textDim }}>
          {shareNote === 'copied'
            ? t('Länken är kopierad.', 'Link copied.')
            : shareNote === 'failed'
            ? t('Kunde inte dela. Kopiera adressen i stället.', "Couldn't share. Copy the address instead.")
            : ''}
        </p>
        {/* Trafikslag direkt på tavlan: vid Stockholm C ska man kunna se bara tågen
            utan att öppna sökpanelen. Visas bara när hållplatsen har mer än ett slag. */}
        {modes.length > 1 || mode !== 'all' ? (
          <ModeFilter modes={modes} mode={mode} onChange={onModeChange} style={{ flexBasis: '100%' }} />
        ) : null}
        {/* Valt trafikslag sparas mellan hållplatser. Säg det, så att ingen tror att bussarna saknas (UX-revisionen, fynd 15). */}
        {mode !== 'all' && hiddenByMode > 0 && !errorMsg ? (
          <p style={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 10px', margin: '2px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
            <span>
              {t(
                `Bara ${(modes.find((m) => m.key === mode)?.label || '').toLowerCase()} visas. ${hiddenByMode} andra avgångar är dolda.`,
                `Showing one mode only. ${hiddenByMode} other departures are hidden.`
              )}
            </span>
            <button type="button" className="tap-44" onClick={() => onModeChange('all')} style={{ border: 'none', background: 'none', padding: 0, color: colors.text, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer', font: 'inherit' }}>
              {t('Visa alla', 'Show all')}
            </button>
          </p>
        ) : null}

        {direction === 'arrivals' ? (
          // Ankomster är ett sällanval: alltid en tydlig väg tillbaka till avgångar.
          <div
            style={{
              flexBasis: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              padding: '8px 12px',
              backgroundColor: colors.surfaceRaised,
              fontSize: 'var(--fs-2)',
            }}
          >
            <span>{t('Du ser ankomster, inte avgångar.', 'You are viewing arrivals, not departures.')}</span>
            <button
              type="button"
              onClick={() => onDirectionChange('departures')}
              style={{
                minHeight: '44px',
                padding: '0 12px',
                border: `1px solid ${colors.text}`,
                background: 'transparent',
                color: colors.text,
                fontWeight: 700,
                fontSize: 'var(--fs-2)',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {t('Visa avgångar', 'Show departures')}
            </button>
          </div>
        ) : null}

      </div>

      {updatedAt && (stale || offline) ? (
        // Gamla tider ska inte gå att missa: en stressad resenär läser inte grå småtext.
        <div
          role="alert"
          style={{
            display: 'flex',
            gap: '10px',
            alignItems: 'flex-start',
            marginBottom: '12px',
            padding: '12px 14px',
            borderRadius: 'var(--radius-card)',
            border: `2px solid ${colors.amber}`,
            backgroundColor: colors.noticeBg,
            color: colors.noticeText,
            fontSize: 'var(--fs-3)',
            lineHeight: 1.4,
          }}
        >
          <span aria-hidden="true">⚠</span>
          <span>
            <strong style={{ display: 'block' }}>
              {offline ? t('Ingen anslutning', 'No connection') : t('Tavlan uppdateras inte just nu', 'The board is not updating right now')}
            </strong>
            {t(
              `Tiderna är från ${updatedLabel}, ${ageMin} min gamla, och kan ha ändrats. Försöker igen…`,
              `These times are from ${updatedLabel}, ${ageMin} min old, and may have changed. Retrying…`
            )}
          </span>
        </div>
      ) : null}


      {errorMsg ? (
        <div
          style={{
            backgroundColor: colors.errorBg,
            color: colors.errorText,
            padding: '16px',
            borderRadius: 0,
            fontSize: 'var(--fs-2)',
          }}
        >
          <strong style={{ display: 'block', fontSize: 'var(--fs-3)' }}>{errorMsg}</strong>
          <span style={{ display: 'block', marginTop: '4px' }}>
            {t(
              'Det är oftast tillfälligt, särskilt under jord. Vi försöker igen automatiskt.',
              'It is usually temporary, especially underground. We retry automatically every 30 seconds.'
            )}
          </span>
          {onRetry ? (
            <button type="button" onClick={onRetry} style={{ ...emptyButton, marginTop: '12px' }}>
              {t('Försök igen', 'Try again')}
            </button>
          ) : null}
        </div>
      ) : loading ? (
        <div role="status" aria-label={t('Hämtar tidtabell i realtid', 'Loading real-time timetable')} className="board-list" style={listStyle(SKELETON_ROWS)}>
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <div
              key={i}
              aria-hidden="true"
              className="skeleton-row"
              style={{
                minHeight: '64px',
                borderBottom: `1px solid ${colors.border}`,
                backgroundColor: colors.surface,
              }}
            />
          ))}
        </div>
      ) : departures.length === 0 ? (
        <div style={emptyState}>
          {filterText.trim() ? (
            <>
              {t('Inga avgångar här matchar', 'No departures here match')} <strong>{filterText.trim()}</strong>.
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', marginTop: '10px' }}>
                {/^\d{2,5}$/.test(filterText.trim()) ? (
                  <button type="button" onClick={() => onShowTrain(filterText.trim())} style={emptyButton}>
                    {t(
                      `Visa tåg ${filterText.trim()}, var det än är`,
                      `Show train ${filterText.trim()}, wherever it is`
                    )}
                  </button>
                ) : null}
                <button type="button" onClick={onClearFilter} style={emptyButton}>
                  {t('Rensa filtret', 'Clear filter')}
                </button>
              </span>
            </>
          ) : mode === 'all' && daytimeEmpty ? (
            <>
              {t(
                'Vi ser inga avgångar härifrån just nu. Det kan vara ett fel hos oss eller hos trafikbolaget, så titta gärna på deras egen tavla också.',
                "We can't see any departures from here right now. It may be a fault on our side or the operator's, so check their own board too."
              )}
              <span style={{ display: 'block', marginTop: '8px', fontWeight: 700, color: colors.text }}>{t('Trafikläget är okänt.', 'Traffic status is unknown.')}</span>
              {/färjel/i.test(stopName) ? (
                <span style={{ display: 'block', marginTop: '8px' }}>
                  <a href="https://www.trafikverket.se/farjerederiet/" target="_blank" rel="noopener noreferrer" style={{ color: colors.text, fontWeight: 700, display: 'inline-flex', alignItems: 'center', minHeight: '44px' }}>
                    {t('Färjerederiets tider och trafikläge', "Färjerederiet's times and status")}
                  </a>
                </span>
              ) : null}
              {onRetry ? (
                <span style={{ display: 'flex', justifyContent: 'center', marginTop: '10px' }}>
                  <button type="button" onClick={onRetry} style={emptyButton}>
                    {t('Hämta igen', 'Load again')}
                  </button>
                </span>
              ) : null}
            </>
          ) : mode === 'all' && direction === 'departures' ? (
            <NightAnswer stopId={stopId} stopName={stopName} now={now} />
          ) : mode === 'all' ? (
            t(
              'Inga avgångar härifrån de närmaste timmarna, varken i realtid eller i tidtabellen.',
              'No departures from here in the next few hours, in real time or in the timetable.'
            )
          ) : (
            t(
              <>
                Inga träffar hittades för valt trafikslag på denna station. Prova att välja <strong>Alla</strong> eller
                byt station.
              </>,
              <>
                Nothing found for the selected mode at this station. Try choosing <strong>All</strong> or change
                station.
              </>
            )
          )}
        </div>
      ) : (
        <>
          {view === 'lines' ? (
            <ul className="board-list" style={listStyle(Math.min(limit, groups.length))}>
              {groups.slice(0, limit).map((items) => (
                <LineGroupRow key={groupKey(items[0])} items={items} direction={direction} now={now} />
              ))}
            </ul>
          ) : (
            <div className="board-list" style={listStyle(Math.min(limit, departures.length))}>
              {departures.slice(0, limit).map((item) => (
                <DepartureRow
                  key={item.id}
                  item={item}
                  direction={direction}
                  now={now}
                  isSelectedTrip={selectedTripId === item.id}
                  onSelectOnBoard={onSelectOnBoard}
                  isMyTrip={isMyTrip(myTrip, item, stopId)}
                  onToggleMyTrip={direction === 'departures' ? onToggleMyTrip : undefined}
                  onShowTrain={onShowTrain}
                  onShowTrip={onShowTrip}
                  onShare={onShareDeparture}
                  stale={stale || offline}
                  walkMinutes={item.id === walkTargetId ? walkMin : null}
                  unreachable={unreachable.has(item.id)}
                  alternative={alternatives.get(item.id) || null}
                  onOpen={onRowOpen}
                  open={openRowId === item.id}
                  onToggle={toggleRow}
                  clockFirst={mode === 'train'}
                  boardName={stopName}
                  transferNote={byteNoteFor(item)}
                  usuallyLate={
                    item.status === 'cancelled'
                      ? ''
                      : usuallyLate(item.line, item.destination, {
                          realtime: item.hasRealtime !== false,
                          minutesLeft: parseLocal(item.expectedAt) === null ? null : Math.floor(((parseLocal(item.expectedAt) as number) - now) / 60000),
                          clock: clockFor(item),
                          train: item.trainStats,
                        })
                  }
                />
              ))}
            </div>
          )}
          {fallback}
          {stopId.startsWith('fv:') ? <FerryConditions stopId={stopId} /> : null}
          {hidden > 0 ? (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE_SIZE)}
              style={{
                display: 'block',
                width: '100%',
                minHeight: '44px',
                marginTop: '10px',
                borderRadius: 0,
                border: `1px solid ${colors.borderStrong}`,
                backgroundColor: colors.surface,
                color: colors.text,
                fontSize: 'var(--fs-2)',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {t(`Visa fler (${hidden} till)`, `Show more (${hidden} more)`)}
            </button>
          ) : null}
        </>
      )}
      {departures.length === 0 && mode === 'all' ? fallback : null}

      {stopId.startsWith('no:') ? (
        <p style={{ fontSize: 'var(--fs-2)', color: colors.textDim, margin: '12px 0 0 0' }}>
          <a href="https://developer.entur.no" target="_blank" rel="noopener noreferrer" className="tap-44" style={{ color: colors.textDim }}>
            {t(
              'Norge: Inneholder data under Norsk lisens for offentlige data (NLOD) tilgjengeliggjort av Entur AS.',
              'Norway: Contains data under the Norwegian licence for Open Government data (NLOD) made available by Entur AS.'
            )}
          </a>
        </p>
      ) : null}
      {stopId.startsWith('fit:') || stopId.startsWith('fil:') ? (
        <p style={{ fontSize: 'var(--fs-2)', color: colors.textDim, margin: '12px 0 0 0' }}>
          {t('Tiderna är svensk tid. I Finland och Estland är klockan en timme mer. ', 'Times are Swedish time. Finland and Estonia are one hour ahead. ')}
          <a
            href={stopId.startsWith('fit:') ? 'https://www.digitraffic.fi' : 'https://digitransit.fi'}
            target="_blank"
            rel="noopener noreferrer"
            className="tap-44"
            style={{ color: colors.textDim }}
          >
            {stopId.startsWith('fit:')
              ? t('Källa: Fintraffic / digitraffic.fi, licens CC 4.0 BY', 'Source: Fintraffic / digitraffic.fi, licence CC 4.0 BY')
              : t('Källa: Digitransit (HSL, Fintraffic m.fl.), licens CC 4.0 BY', 'Source: Digitransit (HSL, Fintraffic and others), licence CC 4.0 BY')}
          </a>
        </p>
      ) : null}
      {stopId.startsWith('dk:') ? (
        <p style={{ fontSize: 'var(--fs-2)', color: colors.textDim, margin: '12px 0 0 0' }}>
          {t(
            'Danmark: tiderna är tidtabellen, inte realtid. Kolla skylten på stationen. ',
            'Denmark: times are the timetable, not live. Check the sign at the station. '
          )}
          <a href="https://www.rejseplanen.dk" target="_blank" rel="noopener noreferrer" className="tap-44" style={{ color: colors.textDim }}>
            {t('Källa: Rejseplanen, licens CC BY 4.0', 'Source: Rejseplanen, licence CC BY 4.0')}
          </a>
        </p>
      ) : null}
      {stopId.startsWith('de:') ? (
        <p style={{ fontSize: 'var(--fs-2)', color: colors.textDim, margin: '12px 0 0 0' }}>
          <a href="https://developers.deutschebahn.com" target="_blank" rel="noopener noreferrer" className="tap-44" style={{ color: colors.textDim }}>
            {t('Källa: Deutsche Bahn (OpenBoards). Kolla spåret på stationen.', 'Source: Deutsche Bahn (OpenBoards). Check the track at the station.')}
          </a>
        </p>
      ) : null}
      {stopId.startsWith('sf:') ? (
        <p style={{ fontSize: 'var(--fs-2)', color: colors.textDim, margin: '12px 0 0 0' }}>
          {t(
            'Tiderna är rederiernas tidtabell, i svensk tid. Förseningen syns när fartyget har lämnat Finland eller Åland. Var i god tid, rederiet stänger incheckningen före avgång. ',
            'Times are the shipping lines’ timetables, in Swedish time. Delays show once the ship has left Finland or Åland. Be early, check-in closes before departure. '
          )}
          <a href="https://www.digitraffic.fi" target="_blank" rel="noopener noreferrer" className="tap-44" style={{ color: colors.textDim }}>
            {t('Förseningar: Fintraffic / digitraffic.fi, licens CC 4.0 BY', 'Delays: Fintraffic / digitraffic.fi, licence CC 4.0 BY')}
          </a>
        </p>
      ) : null}
      {stopId.startsWith('uf:') ? (
        <p style={{ fontSize: 'var(--fs-2)', color: colors.textDim, margin: '12px 0 0 0' }}>
          {t(
            'Tiderna är svensk tid. I Finland och på Åland är klockan en timme mer. Tiden är rederiets senaste besked till hamnen, inte tidtabellen. Var i god tid, rederiet stänger incheckningen före avgång. ',
            'Times are Swedish time. Finland and Åland are one hour ahead. The time is the latest estimate the shipping line gave the port, not the timetable. Be early, check-in closes before departure. '
          )}
          <a href="https://www.digitraffic.fi" target="_blank" rel="noopener noreferrer" className="tap-44" style={{ color: colors.textDim }}>
            {t('Källa: Fintraffic / digitraffic.fi, licens CC 4.0 BY', 'Source: Fintraffic / digitraffic.fi, licence CC 4.0 BY')}
          </a>
        </p>
      ) : null}

      <p style={{ fontSize: 'var(--fs-2)', color: colors.textFaint, margin: '12px 0 0 0' }}>
        {t('Trafikdata från', 'Traffic data from')}{' '}
        <a
          href="https://www.trafiklab.se"
          target="_blank"
          rel="noopener noreferrer"
          className="tap-44"
          style={{ color: colors.textDim }}
        >
          Trafiklab.se
        </a>
        {t(
          ', Trafikverket, SL och Västtrafik. Alla tider är i realtid utom grå tider märkta "tidtabell".',
          ', Trafikverket, SL and Västtrafik. All times are live except grey times marked "timetable".'
        )}
      </p>
    </section>
  );
}

/** "Pendeltåg 41" → commuter, "Gröna linjen 17" → subway: för att visa störningar för valt trafikslag. */
function lineMode(line: string): TransportMode | null {
  const l = line.toLowerCase();
  if (l.includes('linjen') || l.startsWith('tunnelbana')) return 'subway';
  if (l.startsWith('pendeltåg')) return 'commuter';
  if (l.startsWith('buss') || l.includes('flygbuss') || l.includes('expressbuss')) return 'bus';
  if (l.includes('spårv') || l.includes('tvärbana') || l.includes('lidingöbana') || l.includes('nockebybana')) return 'tram';
  if (l.includes('båt') || l.includes('färja')) return 'ferry';
  if (l.includes('tåg')) return 'train';
  return null;
}
