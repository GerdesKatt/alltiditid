'use client';
import React, { useEffect, useState } from 'react';
import ArrivalStats, { legTrainNumbers } from './ArrivalStats';
import Icon from './Icon';
import StrandedTips from './StrandedTips';
import { badgeLook, colors, fonts, textInput } from './styles';
import { useLang } from '../lib/i18n';
import { track } from '../lib/track';
import type { TransportMode } from '../lib/types';
import { appendTrips, startAlternative } from '../lib/plan.mjs';
import { dayLabel, type LegNote, type StartAlt, type PlanLeg, type PlanPoint, type PlanTrip } from '../lib/plannedTrip';
import { listKey } from '../lib/listKeys';
import PlaceSuggest, { placeDetail, type ChosenPlace } from './PlaceSuggest';
import { stockholmDay } from '../lib/sweTime.mjs';
import { spotName } from '../lib/stopText';
import { inSenderName } from '../lib/disruptionText.mjs';
import TicketPicker from './TicketPicker';
import { loadStopIndex } from '../lib/stopIndex';
import { stationByName } from '../lib/carInstead.mjs';
import { AIRPORT_PLACES, at as ticketAt, clockOf, deadline, goalIsStation, onwardMargin, pickFeeder, pickOnward, ticketTrip, type Anchor } from '../lib/ticket.mjs';
import type { TicketBackup } from '../lib/plannedTrip';

type Point = PlanPoint;
type Leg = PlanLeg;
type Trip = PlanTrip;
type Plan = {
  to: string;
  /** Vad texten tolkades som: hållplats, plats (hotell, arena), adress eller område. */
  toKind?: ChosenPlace['kind'];
  toDetail?: string;
  toType?: string;
  /** false: inget passade orden säkert, så resultatet visar andra tänkbara mål. */
  sure?: boolean;
  alternatives?: ChosenPlace[];
  fromHere: boolean;
  /** Den inskrivna starten som den tolkades, t.ex. "Blåklintsvägen 4, Stockholm". */
  from?: string;
  /** Ingen hållplats inom gångavstånd: resan går från närmaste hållplats, så här långt bort. */
  farStart?: { name: string; meters: number };
  date: string;
  time: string;
  arrive: boolean;
  trips: Trip[];
  /** Var "Fler resor" fortsätter: skickas tillbaka som det är. */
  next?: PlanNext;
};
type PlanNext = { origin: string; dest: string; date: string; time: string; from?: string; to?: string };
/** Så många resor till hämtar "Fler resor" (Nils 11 dec 2026). */
const MORE_STEP = 6;
/** Från så långt bort är det "härifrån går inget" + skjuts/taxi (Nils 11 dec 2026: 1 000 m, på landet går man en bit). */
const FAR_START_METERS = 1000;
const kmText = (m: number, sep: string) => (m / 1000).toFixed(1).replace('.', sep);

type Props = {
  /** Det man skrev under "Vart ska du?". */
  goal: string;
  /** Ett valt förslag under fältet: då söks resan dit direkt, utan att gissa. */
  place?: ChosenPlace | null;
  /** Välj ett annat mål ("Menade du …?"). */
  onPlace?: (place: ChosenPlace) => void;
  /** Tavlans hållplats: start om positionen inte går att få. */
  fromId: string;
  fromName: string;
  /** Platsen man skrev in under Avgångar när positionen är avstängd: används i stället för positionen. */
  startAt?: { name: string; lat: number; lon: number } | null;
  /** Spara en resa som Min resa. Med en bokad biljett följer biljetten och reserven med. */
  onSave: (
    to: string,
    from: string,
    trip: Trip,
    ticket?: { anchor: Anchor; backup: TicketBackup | null },
    startAlt?: StartAlt | null,
    access?: { kind: 'car'; from: { lat: number; lon: number }; to: { lat: number; lon: number } }
  ) => void;
  /** Rensa: tömmer Vart ska du? och resultaten. */
  onClear?: () => void;
  /** Planera kring en bokad biljett (valet står överst i Ny resa). */
  ticket?: boolean;
  /** Avgångstiden för den resa som redan är sparad, så att knappen visar Sparad. */
  savedKey: string;
};

/** "SL buss 144": bolaget först, sedan slag och nummer. Utan bolag: "Buss 144". */
export function rideLabel(leg: Leg): string {
  if (leg.kind !== 'ride') return '';
  // "Snabbtåg tåg 566" (äldre sparade resor) → "Snabbtåg 566"
  const line = leg.line.replace(/^(\S*?(tåg|buss|båt))\s+\2\b/i, '$1');
  if (line !== leg.line) return rideLabel({ ...leg, line });
  // Resor sparade före bolagsnamnen: "Länstrafik buss 144" → "Buss 144".
  if (/^länstrafik\s/i.test(leg.line) && !leg.agency) {
    const rest = leg.line.replace(/^länstrafik\s+/i, '');
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  if (!leg.agency || leg.line.toLowerCase().startsWith(leg.agency.toLowerCase())) return leg.line;
  // Tåg heter som på tavlan, med stor bokstav i produktnamnet: "SJ Snabbtåg 531", inte "SJ snabbtåg 531".
  if (/^\S*tåg\b/i.test(leg.line)) return `${leg.agency} ${leg.line.charAt(0).toUpperCase()}${leg.line.slice(1)}`;
  return `${leg.agency} ${leg.line.charAt(0).toLowerCase()}${leg.line.slice(1)}`;
}

/** "spår 2" för tåg och T-bana, "läge A" för buss och spårvagn. */
export function trackText(mode: string, value: string, t: (sv: string, en: string) => string): string {
  if (/^(spår|läge|track|stand)\b/i.test(value)) return value;
  // Flyg: terminalen står redan med ord ("terminal 5").
  if (mode === 'flight') return value;
  return mode === 'bus' || mode === 'tram' ? `${t('Läge', 'Stand')} ${value}` : `${t('Spår', 'Track')} ${value}`;
}

/** Datumet i svensk tid, så att "i dag" och "i morgon" stämmer även på en telefon i en annan tidszon. */
const isoDay = (d: Date) => stockholmDay(d.getTime());

const duration = (min: number) =>
  min >= 60 ? `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim() : `${min} min`;

/** Telefonens position, eller null om den nekas eller dröjer. Frågar bara när man trycker. */
function position(): Promise<{ lat: number; lon: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 }
    );
  });
}

/**
 * Hela resan dit man ska, med byten och gång: buss till Fruängen, T-bana till T-Centralen,
 * regionaltåg till Karlstad. Startar där man står (positionen) eller vid tavlans hållplats.
 */
export default function JourneyPlan({ goal, place, onPlace, fromId, fromName, startAt, onSave, savedKey, onClear, ticket = false }: Props) {
  const { t, lang } = useLang();
  // Tid: nu, eller ett valt datum och klockslag, som avgång eller senaste ankomst.
  const [whenMode, setWhenMode] = useState<'now' | 'later' | 'ticket'>(ticket ? 'ticket' : 'now');
  // "Jag har en biljett": den fasta avgången som resten byggs runt.
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const ticketMode = whenMode === 'ticket';
  // Bil eller skjuts till tåget väljs före sparandet, inte efter (ChatGPT-panelerna, fynd 8).
  const [byCar, setByCar] = useState(false);
  const [carBusy, setCarBusy] = useState(false);
  const carChoice = Boolean(ticketMode && anchor && anchor.kind === 'train' && !anchor.onboard);
  // Resan vidare från tågets sista station till målet (Stockholm C → Härnösand).
  const [onward, setOnward] = useState<Trip[] | null>(null);
  useEffect(() => {
    setWhenMode((m) => (ticket ? 'ticket' : m === 'ticket' ? 'now' : m));
  }, [ticket]);
  const [date, setDate] = useState(() => isoDay(new Date(Date.now() + 86_400_000)));
  const [time, setTime] = useState('08:00');
  const [arrive, setArrive] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(0);
  const [asked, setAsked] = useState('');
  // Var sökningen startade (position eller inskriven plats), för tipsen när man är strandad.
  // Ingen resa alls från platsen (inte fel mål): då visas tipsen för den som är strandad.
  const [noTrip, setNoTrip] = useState(false);
  const [lastPos, setLastPos] = useState<{ lat: number; lon: number } | null>(null);
  // Start: där man står (positionen) eller tavlans hållplats.
  // Annan plats: man skriver var man startar, t.ex. när positionen är avstängd.
  const [fromMode, setFromMode] = useState<'here' | 'stop' | 'other'>('here');
  const [fromText, setFromText] = useState('');
  const [fromPick, setFromPick] = useState<ChosenPlace | null>(null);
  const [fromOpen, setFromOpen] = useState(false);
  const useStop = fromMode === 'stop' && Boolean(fromId);
  const useOther = fromMode === 'other';
  // Bara ett valt förslag räknas, så att man inte söker om för varje bokstav man skriver.
  const fromKey = fromPick ? fromPick.id || `${fromPick.lat},${fromPick.lon}` : '';

  // Positionen redan nekad i webbläsaren: börja med hållplatsen eller ett fält att skriva i,
  // i stället för att fråga och få ett fel.
  useEffect(() => {
    if (startAt || typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    navigator.permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((r) => {
        if (r.state === 'denied') setFromMode((m) => (m === 'here' ? (fromId ? 'stop' : 'other') : m));
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusFrom = () => setTimeout(() => document.getElementById('fran-plats')?.focus(), 0);

  // Med en biljett är avstigningen målet tills man skriver något annat: då behövs inget steg
  // tillbaka upp till "Vart ska du?" för att få veta när man ska gå (granskningen 29 nov, punkt 15).
  const typed = goal.trim();
  const target = typed || (ticketMode && anchor ? anchor.to : '');
  const placeKey = place ? place.id || `${place.lat},${place.lon}` : '';
  const anchorKey = ticketMode && anchor ? `${anchor.number}/${anchor.date}/${anchor.dep}/${anchor.from}/${anchor.to}/${anchor.margin}/${anchor.onboard ? 'ombord' : ''}` : '';
  const query = `${target}|${whenMode}|${anchorKey}|${date}|${time}|${arrive}|${useOther ? `other:${fromKey}` : useStop ? fromId : startAt ? `${startAt.lat},${startAt.lon}` : 'here'}|${placeKey}`;
  const hereName = startAt ? startAt.name : '';
  const stale = plan !== null && asked !== query;

  /** "Fler resor": sex till efter den sista, läggs under de som syns. */
  async function loadMore() {
    if (!plan || !plan.next || moreBusy) return;
    const base = plan;
    setMoreBusy(true);
    setMoreError('');
    try {
      const res = await fetch('/api/trafik?action=plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ more: base.next }),
      });
      const data = (await res.json()) as { trips?: Trip[]; next?: PlanNext; error?: string };
      if (!res.ok) throw new Error(data.error || '');
      const added = Array.isArray(data.trips) ? data.trips.slice(0, MORE_STEP) : [];
      const trips = appendTrips(base.trips, added) as Trip[];
      // Samma sökning ligger kvar: lägg till, annars inget (man hann söka något annat).
      setPlan((cur) => (cur === base ? { ...base, trips, next: added.length ? data.next : undefined } : cur));
      if (!added.length) setMoreError(t('Inga fler resor hittades.', 'No more trips found.'));
      track('funktion', 0, 'fler-resor');
    } catch (e) {
      setMoreError((e as Error).message || t('Kunde inte hämta fler resor.', 'Could not load more trips.'));
    } finally {
      setMoreBusy(false);
    }
  }

  /** POST till reseplaneraren. Kastar med serverns felmeddelande. */
  async function planRequest(body: object): Promise<Plan> {
    const res = await fetch('/api/trafik?action=plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.error || '') as Error & { status?: number; to?: string };
      err.status = res.status;
      err.to = data.to;
      throw err;
    }
    return data as Plan;
  }

  /**
   * Biljetten: resan till stationen (baklänges från avgången, om man inte redan sitter på
   * tåget) och resan vidare från där man kliver av till målet, om målet inte är stationen.
   */
  async function findTicket(a: Anchor) {
    const needOnward = a.kind === 'train' && Boolean(a.arr) && !goalIsStation(a.to, target);
    const fromPosition = !useStop && !useOther;
    try {
      // Vidare: från avstigningen, tidigast ankomsten plus bytet.
      const onwardJob = needOnward
        ? (() => {
            const after = clockOf(ticketAt(a.arrDate || a.date, a.arr || a.dep) + onwardMargin(a.to) * 60_000);
            return planRequest({ to: target, ...(place ? { place } : {}), from: a.to, date: after.date, time: after.time }).catch(() => null);
          })()
        : Promise.resolve(null);

      let feeder: Plan | null = null;
      if (!a.onboard) {
        const pos = fromPosition ? (startAt ? { lat: startAt.lat, lon: startAt.lon } : await position()) : null;
        setLastPos(pos);
        if (fromPosition && !pos && !fromId) {
          setFromMode('other');
          setError(t('Kunde inte få din position. Skriv var du startar under Från.', 'Could not get your location. Type where you start under From.'));
          focusFrom();
          return;
        }
        const start = useOther
          ? fromPick
            ? fromPick.kind === 'stop' && fromPick.id
              ? { fromId: fromPick.id, fromName: fromPick.name }
              : { lat: fromPick.lat, lon: fromPick.lon, fromName: fromPick.name }
            : { from: fromText.trim() }
          : pos || { fromId, fromName };
        const by = clockOf(deadline(a));
        try {
          feeder = await planRequest({ ...ticketTarget(a), ...start, date: by.date, time: by.time, arrive: true, ticket: true });
        } catch (e) {
          const err = e as Error & { status?: number; samePlace?: boolean };
          // Redan vid stationen: ingen resa dit behövs.
          if (err.status === 409) feeder = null;
          else throw e;
        }
      }
      const onwardPlan = await onwardJob;
      setOnward(onwardPlan ? onwardPlan.trips : needOnward ? [] : null);
      setPlan(
        feeder || {
          to: a.to,
          fromHere: false,
          from: a.from,
          date: a.date,
          time: '',
          arrive: false,
          trips: [],
        }
      );
      track('funktion', 0, a.onboard ? 'reseplan_biljett_ombord' : 'reseplan_biljett');
    } catch (e) {
      setError((e as Error).message || t('Hittade ingen resa just nu. Prova en annan tid eller ett mål i närheten.', 'No trip found right now. Try another time or a destination nearby.'));
    } finally {
      setLoading(false);
    }
  }

  async function saveByCar() {
    if (!anchor) return;
    setError('');
    setCarBusy(true);
    const [pos, index] = await Promise.all([startAt ? Promise.resolve({ lat: startAt.lat, lon: startAt.lon }) : position(), loadStopIndex()]);
    setCarBusy(false);
    const to = stationByName(index?.list, anchor.from);
    if (!pos) {
      setError(t('Fick ingen plats, så körtiden går inte att räkna. Skriv var du är under Avgångar, eller välj Kollektivt.', "No location, so the driving time can't be worked out. Type where you are under Departures, or pick Public transport."));
      return;
    }
    if (!to) {
      setError(t(`Hittade inte ${anchor.from} på kartan. Välj Kollektivt i stället.`, `Couldn't find ${anchor.from} on the map. Pick Public transport instead.`));
      return;
    }
    onSave(anchor.to, hereName || t('din position', 'your location'), ticketTrip(null, anchor, null) as Trip, { anchor, backup: null }, null, { kind: 'car', from: pos, to: { lat: to.lat, lon: to.lon } });
    track('funktion', 0, 'biljett_bil');
  }

  async function find() {
    const fromPosition = !useStop && !useOther;
    if (target.length < 2) return;
    if (ticketMode && !anchor) {
      setError(t('Skriv numret på biljetten först.', 'Type the number on your ticket first.'));
      return;
    }
    if (useOther && fromText.trim().length < 2) {
      setError(t('Skriv var du startar.', 'Type where you start.'));
      focusFrom();
      return;
    }
    setLoading(true);
    setError('');
    setNoTrip(false);
    setPlan(null);
    setOnward(null);
    setOpen(0);
    setAsked(query);
    if (ticketMode && anchor) {
      await findTicket(anchor);
      return;
    }
    const pos = fromPosition ? (startAt ? { lat: startAt.lat, lon: startAt.lon } : await position()) : null;
    setLastPos(pos ? { lat: pos.lat, lon: pos.lon } : null);
    if (fromPosition && !pos && !fromId) {
      // Ingen position och ingen hållplats: låt en skriva var man startar, direkt här.
      setLoading(false);
      setFromMode('other');
      setError(t('Kunde inte få din position. Skriv var du startar under Från.', 'Could not get your location. Type where you start under From.'));
      focusFrom();
      return;
    }
    const start = useOther
      ? fromPick
        ? fromPick.kind === 'stop' && fromPick.id
          ? { fromId: fromPick.id, fromName: fromPick.name }
          : { lat: fromPick.lat, lon: fromPick.lon, fromName: fromPick.name }
        : { from: fromText.trim() }
      : pos
        ? pos
        : { fromId, fromName };
    try {
      const res = await fetch('/api/trafik?action=plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: target,
          ...(place ? { place } : {}),
          ...start,
          ...(whenMode === 'later' ? { date, time, arrive } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNoTrip(res.status === 404 && Boolean(data.to));
        throw new Error(data.error || '');
      }
      setPlan(data as Plan);
      setMoreError('');
      track('funktion', 0, 'reseplan');
    } catch (e) {
      setError((e as Error).message || t('Hittade ingen resa just nu. Prova en annan tid eller ett mål i närheten.', 'No trip found right now. Try another time or a destination nearby.'));
    } finally {
      setLoading(false);
    }
  }

  // Tömt fält: glöm förra sökningen, så att ett nytt mål börjar från början.
  useEffect(() => {
    if (target.length === 0) {
      setPlan(null);
      setAsked('');
      setError('');
    }
  }, [target]);

  // Valt ett förslag: sök resan dit direkt. Pågår en sökning när man trycker väntar vi in den
  // och söker sedan (förut hände inget alls då).
  useEffect(() => {
    if (place && !loading && asked !== query && !(ticketMode && !anchor)) find();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeKey, loading]);

  // Har man redan sökt och byter tid eller start: sök om av sig själv (samma mål).
  useEffect(() => {
    if (!asked || loading || asked === query || asked.split('|')[0] !== target) return;
    if (ticketMode && !anchor) return;
    const timer = setTimeout(() => find(), 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Med biljett syns rutan för numret direkt, även innan målet är skrivet,
  // så att man kan börja med biljetten (det man har i handen). Resten väntar på målet.
  if (target.length < 2 && !ticketMode) return null;
  const hasGoal = target.length >= 2;

  // Med en biljett: en förbindelse med god marginal, och den sista som hinner som reserv.
  // Ingen resa dit (redan på tåget, eller redan vid stationen): bara tåget och resan vidare.
  const noFeeder = Boolean(ticketMode && anchor && plan && (anchor.onboard || plan.trips.length === 0));
  const ticketPick =
    ticketMode && anchor && plan && !noFeeder ? pickFeeder(plan.trips, deadline(anchor), ticketAt(anchor.date, anchor.dep), Date.now()) : null;
  // Resan vidare från avstigningen, tidigast när tåget är framme plus bytet.
  const onwardTrip =
    ticketMode && anchor && onward && anchor.arr
      ? pickOnward(onward, ticketAt(anchor.arrDate || anchor.date, anchor.arr) + onwardMargin(anchor.to) * 60_000)
      : null;
  const onwardMissing = Boolean(ticketMode && anchor && onward && !onwardTrip);
  type Shown = { trip: Trip; feeder: Trip | null; tag?: string };
  const shown: Shown[] =
    ticketMode && anchor && plan
      ? noFeeder
        ? [{ trip: ticketTrip(null, anchor, onwardTrip), feeder: null }]
        : ticketPick && ticketPick.main
          ? [
              {
                trip: ticketTrip(ticketPick.main, anchor, onwardTrip),
                feeder: ticketPick.main,
                tag: ticketPick.tight ? t('Snålt, men först fram', 'Tight, but earliest') : t('Rekommenderas', 'Recommended'),
              },
              ...(ticketPick.backup
                ? [{ trip: ticketTrip(ticketPick.backup, anchor, onwardTrip), feeder: ticketPick.backup, tag: t('Reserv om du missar den', 'Backup if you miss it') }]
                : []),
            ]
          : []
      : (plan?.trips || []).map((trip) => ({ trip, feeder: null }));
  const backupOf = (feeder: Trip | null): TicketBackup | null => {
    if (!ticketPick || !ticketPick.backup || !feeder || feeder !== ticketPick.main) return null;
    const first = ticketPick.backup.legs.find((l) => l.kind === 'ride');
    return first && first.kind === 'ride' ? { dep: first.from.time, line: rideLabel(first), from: first.from.name } : null;
  };

  const tomorrow = isoDay(new Date(Date.now() + 86_400_000));
  const chip = (on: boolean): React.CSSProperties => ({
    minHeight: '44px',
    padding: '0 12px',
    // Valt läge visas med streck under, som flikarna: bara sista handlingen är en fylld knapp
    // (facit: en primär per skärm; granskningen varv två, punkt 6).
    border: `1px solid ${on ? colors.text : colors.borderStrong}`,
    boxShadow: on ? `inset 0 -3px 0 ${colors.text}` : 'none',
    backgroundColor: 'transparent',
    color: colors.text,
    fontSize: 'var(--fs-2)',
    fontWeight: 700,
    cursor: 'pointer',
  });

  return (
    <div style={{ marginTop: '14px' }}>
      <fieldset style={{ border: 'none', margin: '0 0 12px', padding: 0 }}>
        <legend style={{ ...label, marginBottom: '6px' }}>{ticketMode ? t('Din biljett', 'Your ticket') : t('När', 'When')}</legend>
        <div style={{ display: ticketMode ? 'none' : 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <button type="button" aria-pressed={whenMode === 'now'} onClick={() => setWhenMode('now')} style={chip(whenMode === 'now')}>
            {t('Nu', 'Now')}
          </button>
          <button
            type="button"
            aria-pressed={whenMode === 'later' && date === tomorrow}
            onClick={() => {
              setWhenMode('later');
              setDate(tomorrow);
            }}
            style={chip(whenMode === 'later' && date === tomorrow)}
          >
            {t('I morgon', 'Tomorrow')}
          </button>
          <button
            type="button"
            aria-pressed={whenMode === 'later' && date !== tomorrow}
            onClick={() => setWhenMode('later')}
            style={chip(whenMode === 'later' && date !== tomorrow)}
          >
            {t('Annan dag', 'Other day')}
          </button>
        </div>
        {ticketMode ? <TicketPicker goal={typed} near={startAt ? { lat: startAt.lat, lon: startAt.lon } : null} onAnchor={(a) => {
          setAnchor(a);
          // Biljetten är hittad: "Skriv numret på biljetten först" gäller inte längre.
          if (a) setError('');
        }} /> : null}
        {whenMode === 'later' ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '8px', marginTop: '10px' }}>
            <label style={fieldLabel}>
              {t('Datum', 'Date')}
              <input type="date" value={date} min={isoDay(new Date())} onChange={(e) => setDate(e.target.value)} style={field} />
            </label>
            <label style={fieldLabel}>
              {t('Tid', 'Time')}
              <input type="time" value={time} step={300} onChange={(e) => setTime(e.target.value)} style={field} />
            </label>
            <label style={fieldLabel}>
              <span className="sr-only">{t('Tiden gäller', 'The time is')}</span>
              <select value={arrive ? 'arr' : 'dep'} onChange={(e) => setArrive(e.target.value === 'arr')} style={field}>
                <option value="dep">{t('Åk efter', 'Leave after')}</option>
                <option value="arr">{t('Framme senast', 'Arrive by')}</option>
              </select>
            </label>
          </div>
        ) : null}
      </fieldset>
      {hasGoal ? (
      <>
      {/* Sitter man redan på tåget behövs ingen start. */}
      <fieldset style={{ border: 'none', margin: '0 0 14px', padding: 0, display: ticketMode && anchor?.onboard ? 'none' : undefined }}>
        <legend style={{ ...label, marginBottom: '6px' }}>{t('Från', 'From')}</legend>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <button type="button" aria-pressed={fromMode === 'here'} onClick={() => setFromMode('here')} style={chip(fromMode === 'here')}>
            {hereName || t('Där jag är', 'Where I am')}
          </button>
          {fromId && fromName !== hereName ? (
            <button type="button" aria-pressed={useStop} onClick={() => setFromMode('stop')} style={chip(useStop)}>
              {fromName}
            </button>
          ) : null}
          <button
            type="button"
            aria-pressed={useOther}
            onClick={() => {
              setFromMode('other');
              focusFrom();
            }}
            style={chip(useOther)}
          >
            {t('Annan plats', 'Somewhere else')}
          </button>
        </div>
        {useOther ? (
          <div style={{ marginTop: '8px' }}>
            <label htmlFor="fran-plats" className="sr-only">
              {t('Var startar du?', 'Where do you start?')}
            </label>
            <input
              spellCheck={false}
              id="fran-plats"
              type="text"
              value={fromText}
              autoComplete="off"
              enterKeyHint="search"
              role="combobox"
              aria-expanded={fromOpen && fromText.trim().length >= 2}
              aria-controls="fran-plats-lista"
              onChange={(e) => {
                setFromText(e.target.value);
                setFromPick(null);
                setFromOpen(true);
              }}
              onFocus={() => setFromOpen(true)}
              onBlur={() => setFromOpen(false)}
              onKeyDown={(e) => {
                if (listKey(e, 'fran-plats-lista')) return;
                if (e.key === 'Escape') setFromOpen(false);
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setFromOpen(false);
                  (e.currentTarget as HTMLInputElement).blur();
                  find();
                }
              }}
              placeholder={t('Var startar du? Hållplats eller adress', 'Where do you start? Stop or address')}
              style={{ ...textInput(colors.borderStrong), display: 'block', width: '100%', minHeight: '48px', fontSize: 'var(--fs-3)' }}
            />
            {fromOpen ? (
              <PlaceSuggest
                text={fromText}
                nearStopId={fromId || undefined}
                listId="fran-plats-lista"
                onPick={(p) => {
                  setFromText(p.name);
                  setFromPick(p);
                  setFromOpen(false);
                }}
              />
            ) : null}
          </div>
        ) : null}
      </fieldset>
      {carChoice && anchor ? (
        <div role="group" aria-labelledby="biljett-dit" style={{ margin: '0 0 10px' }}>
          <p id="biljett-dit" style={{ margin: '0 0 6px', fontSize: 'var(--fs-2)', fontWeight: 700 }}>
            {t(`Hur tar du dig till ${anchor.from}?`, `How are you getting to ${anchor.from}?`)}
          </p>
          <div style={{ display: 'flex', gap: '8px' }}>
            {([[false, t('Kollektivt', 'Public transport')], [true, t('Bil eller skjuts', 'Car or a lift')]] as const).map(([car, text]) => (
              <button
                key={text}
                type="button"
                aria-pressed={byCar === car}
                onClick={() => setByCar(car)}
                style={{ ...chip(byCar === car), flex: 1 }}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <button
        id="sok-resa"
        type="button"
        onClick={() => (carChoice && byCar ? saveByCar() : find())}
        disabled={loading || carBusy}
        style={{ ...primary, width: '100%', minHeight: '52px', fontSize: 'var(--fs-3)', opacity: loading ? 0.7 : 1 }}
      >
        {carBusy
          ? t('Räknar…', 'Working out…')
          : carChoice && byCar
          ? `${t('Spara och räkna körtiden', 'Save and work out the drive')} →`
          : loading
          ? t('Söker resa…', 'Finding a trip…')
          : ticketMode && anchor && !anchor.onboard
          ? `${t('Räkna när jag ska gå', 'Work out when to leave')} →`
          : `${t('Sök resa', 'Find trip')} →`}
      </button>
      {fromMode === 'here' && !(ticketMode && anchor?.onboard) ? (
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
          {hereName
            ? t(`Startar vid ${hereName}, som du skrev under Avgångar.`, `Starts at ${hereName}, as you typed under Departures.`)
            : t(
                'Startar där du står. Positionen används bara för sökningen och sparas inte.',
                'Starts where you are. Your location is only used for the search and is not stored.'
              )}
        </p>
      ) : null}

      <div aria-live="polite">
        {error ? <p style={{ margin: '12px 0 0', fontSize: 'var(--fs-3)', color: colors.textSoft }}>{error}</p> : null}
        {error && noTrip && lastPos ? <StrandedTips lat={lastPos.lat} lon={lastPos.lon} /> : null}

        {plan && !stale ? (
          <section aria-label={t(`Resor till ${plan.to}`, `Trips to ${plan.to}`)} style={{ marginTop: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              {/* Vad texten tolkades som, tydligt, så att man ser om det blev fel mål. */}
              <p style={{ margin: 0, fontSize: 'var(--fs-3)', fontWeight: 700 }}>
                <span style={{ fontWeight: 400, color: colors.textDim }}>{t('Till', 'To')} </span>
                {ticketMode && anchor ? (onwardTrip ? target : anchor.to || target) : plan.to}
              </p>
              {ticketMode && anchor ? (
                <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                  {t(`Via ${anchor.from}, med din biljett`, `Via ${anchor.from}, with your ticket`)}
                </p>
              ) : plan.toKind ? (
                <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                  {placeDetail({ kind: plan.toKind, name: plan.to, detail: plan.toDetail, type: plan.toType || place?.type }, lang)}
                </p>
              ) : null}
            <p style={{ ...label, marginTop: '8px' }}>
              {plan.fromHere ? (hereName ? t(`Från ${hereName}`, `From ${hereName}`) : t('Från din position', 'From your location')) : t(`Från ${plan.from || fromName}`, `From ${plan.from || fromName}`)}
              {plan.date ? ` · ${dayLabel(plan.date, Date.now(), lang)}` : ''}
              {plan.time ? ` · ${plan.arrive ? t('framme', 'arrive') : t('efter', 'after')} ${plan.time}` : ''}
            </p>
            </div>
            {onClear ? (
              <button
                type="button"
                onClick={() => {
                  setPlan(null);
                  setAsked('');
                  onClear();
                }}
                style={{
                  flexShrink: 0,
                  minHeight: '44px',
                  marginTop: '-8px',
                  padding: 0,
                  border: 'none',
                  background: 'none',
                  color: colors.text,
                  fontSize: 'var(--fs-2)',
                  fontWeight: 700,
                  textDecoration: 'underline',
                  textUnderlineOffset: '3px',
                  cursor: 'pointer',
                }}
              >
                {t('Rensa', 'Clear')}
              </button>
            ) : null}
            </div>
            {plan.farStart && plan.farStart.meters >= FAR_START_METERS ? (
              <p style={{ margin: '10px 0 4px', fontSize: 'var(--fs-2)', color: colors.textSoft, lineHeight: 1.5 }}>
                {t(
                  `Härifrån går inget. Närmaste hållplats med resor hela vägen är ${plan.farStart.name}, ${kmText(plan.farStart.meters, ',')} km bort. Gå, cykla eller ta skjuts dit, resorna nedan går därifrån.`,
                  `Nothing leaves from here. The nearest stop with trips all the way is ${plan.farStart.name}, ${kmText(plan.farStart.meters, '.')} km away. Walk, cycle or get a lift there; the trips below start there.`
                )}
              </p>
            ) : plan.farStart ? (
              <p style={{ margin: '10px 0 4px', fontSize: 'var(--fs-2)', color: colors.textSoft, lineHeight: 1.5 }}>
                {t(
                  `Resorna går från ${plan.farStart.name}, ${plan.farStart.meters} m bort.`,
                  `The trips leave from ${plan.farStart.name}, ${plan.farStart.meters} m away.`
                )}
              </p>
            ) : null}
            {plan.farStart && plan.farStart.meters >= FAR_START_METERS && lastPos ? <StrandedTips lat={lastPos.lat} lon={lastPos.lon} /> : null}
            {plan.sure === false ? (
              <div style={{ margin: '10px 0 4px' }}>
                <p style={{ margin: '0 0 6px', fontSize: 'var(--fs-2)', color: colors.amber }}>
                  {t(`Hittade inget som heter exakt ”${target}”. Stämmer målet?`, `Found nothing named exactly “${target}”. Is this the right place?`)}
                </p>
                {plan.alternatives?.length && onPlace ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: 'var(--fs-2)', color: colors.textDim }}>{t('Menade du', 'Did you mean')}</span>
                    {plan.alternatives.map((a, i) => (
                      <button
                        key={`${a.name}-${i}`}
                        type="button"
                        onClick={() => onPlace(a)}
                        title={placeDetail(a, lang)}
                        style={{ ...chip(false), minHeight: '44px', fontWeight: 700 }}
                      >
                        {a.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            {ticketMode && anchor ? (
              // Biljetten är ankaret: allt annat räknas baklänges från den.
              <div style={{ margin: '10px 0 4px', padding: '10px 12px', border: `2px solid ${colors.text}` }}>
                <strong style={{ display: 'block', fontSize: 'var(--fs-3)' }}>
                  {anchor.label}
                  {anchor.to ? ` ${t('till', 'to')} ${anchor.to}` : ''} · {anchor.dep}
                  {anchor.track ? `, ${anchor.kind === 'train' ? trackText('train', anchor.track, t) : anchor.track}` : ''}
                </strong>
                {anchor.onboard ? (
                  <span style={{ display: 'block', marginTop: '2px', fontSize: 'var(--fs-2)' }}>
                    {t(`Du sitter på tåget och kliver av i ${anchor.to}`, `You are on the train and get off at ${anchor.to}`)} {anchor.arr}
                  </span>
                ) : (
                  <span style={{ display: 'block', marginTop: '2px', fontSize: 'var(--fs-2)' }}>
                    {t(`Var på ${anchor.from} senast`, `Be at ${anchor.from} by`)} <strong>{clockOf(deadline(anchor)).time}</strong>
                    <span style={{ color: colors.textDim }}> · {t(`${anchor.margin} min marginal`, `${anchor.margin} min to spare`)}</span>
                  </span>
                )}
                {ticketPick?.none ? (
                  // Ingen resa hinner till påstigningen: säg det, och föreslå ingenting.
                  <span style={{ display: 'block', marginTop: '6px', fontSize: 'var(--fs-3)', color: colors.amber, fontWeight: 700, lineHeight: 1.4 }}>
                    {t(
                      `Du hinner inte till ${anchor.from} före ${anchor.dep} härifrån. Kliver du på någon annanstans, eller sitter du redan på tåget? Ändra under Din biljett.`,
                      `You can't get to ${anchor.from} before ${anchor.dep} from here. Boarding somewhere else, or already on the train? Change it under Your ticket.`
                    )}
                  </span>
                ) : ticketPick?.tight ? (
                  <span style={{ display: 'block', marginTop: '4px', fontSize: 'var(--fs-2)', color: colors.amber, fontWeight: 700 }}>
                    {t('Ingen resa hinner fram med hela marginalen. Åk så tidigt du kan.', 'No trip gets you there with the full margin. Leave as early as you can.')}
                  </span>
                ) : ticketPick && !ticketPick.backup ? (
                  <span style={{ display: 'block', marginTop: '4px', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                    {t('Det går glest härifrån, så det finns ingen senare som hinner.', 'Departures are sparse here, so there is no later one that makes it.')}
                  </span>
                ) : null}
                {onwardTrip ? (
                  <span style={{ display: 'block', marginTop: '4px', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                    {t(`Sedan vidare från ${anchor.to} till ${target}, framme ${onwardTrip.arr}.`, `Then on from ${anchor.to} to ${target}, arriving ${onwardTrip.arr}.`)}
                  </span>
                ) : onwardMissing ? (
                  <span style={{ display: 'block', marginTop: '4px', fontSize: 'var(--fs-2)', color: colors.amber }}>
                    {t(
                      `Hittade ingen resa vidare från ${anchor.to} till ${target} efter ${anchor.arr}. Resan nedan slutar i ${anchor.to}.`,
                      `Found no trip on from ${anchor.to} to ${target} after ${anchor.arr}. The trip below ends at ${anchor.to}.`
                    )}
                  </span>
                ) : null}
              </div>
            ) : null}
            <ol style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
              {shown.map(({ trip, feeder, tag }, i) => {
                const expanded = open === i;
                const rides = trip.legs.filter((l) => l.kind === 'ride');
                return (
                  <li key={`${trip.dep}-${i}`} style={{ borderTop: `1px solid ${i === 0 ? colors.text : colors.border}` }}>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? -1 : i)}
                      style={{
                        display: 'flex',
                        width: '100%',
                        alignItems: 'baseline',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '2px 12px',
                        minHeight: '56px',
                        padding: '10px 0',
                        border: 'none',
                        background: 'none',
                        color: colors.text,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <span style={{ fontFamily: fonts.display, fontSize: 'var(--fs-5)', fontWeight: 800, letterSpacing: '-0.015em' }}>
                        {trip.dep}–{trip.arr}
                        {trip.arrDate && trip.depDate && trip.arrDate !== trip.depDate ? (
                          <sup style={{ fontSize: 'var(--fs-1)', marginLeft: '2px' }}>+1</sup>
                        ) : null}
                      </span>
                      <span style={{ fontSize: 'var(--fs-2)', color: colors.textDim }}>
                        {duration(trip.minutes)} ·{' '}
                        {trip.changes === 0
                          ? t('inga byten', 'direct')
                          : t(`${trip.changes} byte${trip.changes > 1 ? 'n' : ''}`, `${trip.changes} change${trip.changes > 1 ? 's' : ''}`)}
                      </span>
                      <span style={{ flexBasis: '100%', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                        {rides.map(rideLabel).join(' → ')}
                      </span>
                      {/* Ett byte hinns inte med de levande tiderna (lib/plan.mjs missedTransfer). */}
                      {trip.unreachable ? (
                        <span style={{ flexBasis: '100%', display: 'inline-flex', gap: '4px', alignItems: 'center', fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.delayedText }}>
                          <Icon name="alert" size={14} />
                          {t('Bytet hinns inte längre', 'The connection can no longer be made')}
                        </span>
                      ) : null}
                      {/* Störning på någon del (lib/legNotes.mjs): syns innan man öppnar resan. */}
                      {rides.some((l) => l.kind === 'ride' && l.notes?.length) ? (
                        <span style={{ flexBasis: '100%', display: 'inline-flex', gap: '4px', alignItems: 'center', fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.delayedText }}>
                          <Icon name="alert" size={14} />
                          {t('Störning på resan', 'Disruption on this trip')}
                        </span>
                      ) : null}
                      {tag ? (
                        <span style={{ ...label, flexBasis: '100%', marginTop: '2px', color: i === 0 ? colors.text : colors.textDim }}>
                          {tag}
                          {anchor && feeder ? ` · ${t(`på ${anchor.from}`, `at ${anchor.from}`)} ${feeder.arr}` : ''}
                        </span>
                      ) : null}
                    </button>
                    {expanded ? (
                      <>
                        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                          {trip.legs.map((l, j) => (
                            <LegRow key={j} leg={l} />
                          ))}
                        </ol>
                        <div style={{ margin: '4px 0 14px' }}>
                          {savedKey === `${trip.depDate} ${trip.dep}` ? (
                            <span style={{ ...secondary, display: 'inline-flex', alignItems: 'center' }}>✓ {t('Sparad som min resa', 'Saved as my trip')}</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                const from = plan.fromHere ? hereName || t('din position', 'your location') : plan.from || fromName;
                                if (ticketMode && anchor) {
                                  // Hela resan: dit, bytet med marginal och biljetten sist.
                                  onSave(onwardTrip ? target : anchor.to || target, anchor.onboard ? anchor.label : from, trip, { anchor, backup: backupOf(feeder) });
                                } else onSave(plan.to, from, trip, undefined, startAlternative(trip, plan.trips));
                                track('funktion', 0, 'reseplan_spara');
                              }}
                              style={primary}
                            >
                              {t('Spara som min resa', 'Save as my trip')}
                            </button>
                          )}
                        </div>
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ol>
            {!ticketMode && plan.next ? (
              <div style={{ marginTop: '12px' }}>
                <button
                  type="button"
                  disabled={moreBusy}
                  aria-busy={moreBusy}
                  onClick={() => void loadMore()}
                  style={{ ...secondary, width: '100%', opacity: moreBusy ? 0.6 : 1 }}
                >
                  {moreBusy ? t('Hämtar fler resor…', 'Loading more trips…') : t('Fler resor', 'More trips')}
                </button>
                {moreError ? (
                  <p role="status" style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', color: colors.amber }}>
                    {moreError}
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
      </>
      ) : null}
    </div>
  );
}

/** Vart förbindelsen ska: stationen (sökt på namnet) eller flygplatsens terminal. */
function ticketTarget(anchor: Anchor): { to: string; place?: { kind: 'poi'; name: string; lat: number; lon: number } } {
  const air = anchor.kind === 'flight' && anchor.airport ? AIRPORT_PLACES[anchor.airport] : null;
  if (air) return { to: air.name, place: { kind: 'poi', name: air.name, lat: air.lat, lon: air.lon } };
  return { to: anchor.from };
}

/** Linjenumret i en bricka i linjens färg, som på tavlan. */
export function LineBadge({ leg, large = false }: { leg: Leg; large?: boolean }) {
  if (leg.kind !== 'ride') return null;
  const num = leg.line.match(/\S+$/)?.[0] || leg.line;
  return (
    <span
      aria-hidden="true"
      style={{
        flexShrink: 0,
        alignSelf: large ? 'center' : 'flex-start',
        minWidth: large ? '52px' : '44px',
        padding: large ? '4px 8px' : '3px 6px',
        boxSizing: 'border-box',
        ...badgeLook({ line: leg.line, transportMode: leg.mode as TransportMode }),
        fontFamily: fonts.display,
        fontWeight: 800,
        fontSize: large ? 'var(--fs-4)' : 'var(--fs-2)',
        textAlign: 'center',
      }}
    >
      {num}
    </span>
  );
}

/**
 * En störning på en del av resan. Rubriken syns, och hållplatsen när rubriken handlar om en
 * hållplats. Tryck visar hela texten från SL eller bolaget (Nils 16 dec 2026: "Hållplats
 * flyttad Sockengränd" sa inte vilken hållplats och gick inte att trycka på).
 */
function LegNoteRow({ note }: { note: LegNote }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const stops = note.stops || [];
  const detail = note.detail ? inSenderName(note.detail, note.from) : '';
  const more = Boolean(detail || stops.length);
  const stopLine = stops.length
    ? `${stops.length === 1 ? t('Hållplats', 'Stop') : t('Hållplatser', 'Stops')}: ${stops.slice(0, 3).join(', ')}${stops.length > 3 ? ` ${t(`och ${stops.length - 3} till`, `and ${stops.length - 3} more`)}` : ''}`
    : '';
  const aboutStop = /hållplats|läge|flytt|stop/i.test(note.text);
  const head = (
    <>
      <span style={{ flex: 'none' }}>
        <Icon name="alert" size={14} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        {inSenderName(note.text, note.from)} <span style={{ fontWeight: 400, color: colors.textDim }}>({note.from})</span>
        {stopLine && (aboutStop || open) ? (
          <span style={{ display: 'block', fontWeight: 400, color: colors.text }}>{stopLine}</span>
        ) : null}
      </span>
      {more ? (
        <span aria-hidden="true" style={{ flex: 'none', display: 'inline-block', fontWeight: 400, color: colors.textDim, transform: open ? 'rotate(180deg)' : 'none' }}>
          ⌄
        </span>
      ) : null}
    </>
  );
  const row: React.CSSProperties = { display: 'flex', gap: '4px', margin: '2px 0', color: colors.delayedText, fontWeight: 700 };
  if (!more) return <span style={row}>{head}</span>;
  return (
    <span style={{ display: 'block' }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ ...row, width: '100%', minHeight: '32px', padding: 0, border: 'none', background: 'none', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
      >
        {head}
        <span className="sr-only">{open ? t(' Dölj', ' Hide') : t(' Visa hela texten', ' Show full text')}</span>
      </button>
      {open && detail ? (
        <span style={{ display: 'block', margin: '2px 0 6px 18px', fontWeight: 400, color: colors.text, whiteSpace: 'pre-line' }}>{detail}</span>
      ) : null}
    </span>
  );
}

export function LegRow({ leg }: { leg: Leg }) {
  const { t } = useLang();
  if (leg.kind === 'walk') {
    return (
      <li style={{ display: 'flex', gap: '12px', padding: '8px 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
        <span aria-hidden="true" style={{ width: '44px', flexShrink: 0, textAlign: 'center' }}>
          <Icon name="walk" />
        </span>
        <span>
          {leg.transfer ? (
            // Byte: kort gång, och bytestiden (marginal) som en egen uppgift.
            <>
              {/* Bytestiden räknar med rulltrappor, spärrar och marginal. Sträckan från ResRobot är
                  ofta ett standardvärde (100 m), så den visas inte. */}
              {t('Byte till', 'Change to')} {spotName(leg.to.name, t('målet', 'your destination'))}
              {leg.minutes ? ` · ${t('räkna med', 'allow')} ${leg.minutes} min` : ''}
            </>
          ) : (
            <>
              {t('Gå', 'Walk')} {leg.minutes} min{leg.meters ? ` (${leg.meters} m)` : ''} {t('till', 'to')} {spotName(leg.to.name, t('målet', 'your destination'))}
              {leg.wait ? `, ${t('sedan', 'then')} ${leg.wait} min ${t('till avgång', 'until departure')}` : ''}
            </>
          )}
        </span>
      </li>
    );
  }
  const late = (p: Point) => p.rtTime && p.rtTime !== p.time;
  const time = (p: Point) => (
    <span style={{ fontWeight: 700, color: late(p) ? colors.amber : colors.text }}>{p.rtTime || p.time}</span>
  );
  return (
    <li style={{ display: 'flex', gap: '12px', padding: '8px 0', borderTop: `1px solid ${colors.border}` }}>
      <LineBadge leg={leg} />
      <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-2)', lineHeight: 1.45 }}>
        <strong style={{ display: 'block', fontSize: 'var(--fs-3)', textDecoration: leg.cancelled ? 'line-through' : 'none' }}>
          {rideLabel(leg)}
          {leg.direction ? ` ${t('mot', 'to')} ${leg.direction}` : ''}
        </strong>
        {leg.cancelled ? <span style={{ display: 'block', color: colors.amber, fontWeight: 700 }}>{t('Inställd', 'Cancelled')}</span> : null}
        {leg.replacement ? <span style={{ display: 'block', color: colors.amber, fontWeight: 700 }}>{t('Ersättningstrafik', 'Replacement service')}</span> : null}
        {leg.booking ? (
          <span style={{ display: 'block', color: colors.amber, fontWeight: 700 }}>{t('Måste beställas i förväg', 'Must be booked in advance')}</span>
        ) : null}
        {(leg.notes || []).map((n) => (
          <LegNoteRow key={n.text} note={n} />
        ))}
        <span style={{ display: 'block' }}>
          {time(leg.from)} {spotName(leg.from.name, t('start', 'start'))}
          {leg.from.track ? `, ${trackText(leg.mode, leg.from.track, t)}` : ''}
        </span>
        <span style={{ display: 'block' }}>
          {time(leg.to)} {spotName(leg.to.name, t('målet', 'your destination'))}
        </span>
        {leg.cancelled ? null : <ArrivalStats numbers={legTrainNumbers(leg)} station={leg.to.name} time={leg.to.time} />}
      </span>
      {/* Hur länge man åker på just den här delen. */}
      {leg.minutes > 0 ? (
        <span style={{ flexShrink: 0, alignSelf: 'flex-start', fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.textDim, whiteSpace: 'nowrap' }}>
          <span className="sr-only">{t('Restid', 'Travel time')} </span>
          {duration(leg.minutes)}
        </span>
      ) : null}
    </li>
  );
}

const label: React.CSSProperties = {
  margin: 0,
  fontFamily: 'var(--font-display)',
  fontStretch: 'var(--stretch-wide)',
  fontSize: 'var(--fs-1)',
  fontWeight: 700,
  letterSpacing: '0.01em',
  color: colors.textDim,
};

const fieldLabel: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '4px',
  fontSize: 'var(--fs-2)',
  fontWeight: 700,
  color: colors.textDim,
};

const field: React.CSSProperties = {
  minHeight: '44px',
  padding: '0 10px',
  border: `1px solid ${colors.borderStrong}`,
  borderRadius: 0,
  backgroundColor: colors.surface,
  color: colors.text,
  fontSize: 'var(--fs-3)',
  fontFamily: 'inherit',
};

const primary: React.CSSProperties = {
  minHeight: '48px',
  padding: '0 16px',
  border: 'none',
  backgroundColor: colors.accentStrong,
  color: colors.onAccent,
  fontSize: 'var(--fs-3)',
  fontWeight: 700,
  cursor: 'pointer',
};

const secondary: React.CSSProperties = {
  minHeight: '48px',
  padding: '0 14px',
  border: `1px solid ${colors.borderStrong}`,
  background: 'transparent',
  color: colors.text,
  fontSize: 'var(--fs-2)',
  fontWeight: 700,
  cursor: 'pointer',
};
