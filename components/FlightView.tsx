'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { markTrackChanges } from '../lib/trackChanges.mjs';
import type { BoardDirection, Flight, SecurityQueue } from '../lib/types';
import { AIRPORTS, airportByIata, type Airport, dayChip, dayHeading, flightDays, flightMatches, futureFlightDay, otherAirports } from '../lib/flights.mjs';
import { airlinePhone, linkAirports, timetableSource, type LinkAirport } from '../lib/hubFlights.mjs';
import { parseLocal } from '../lib/lineFormat';
import DirectionToggle from './DirectionToggle';
import QueueForecast from './QueueForecast';
import { gatePlan, gateStage, queueNowFor, typicalQueueFor, gateClosedByAirport } from '../lib/gateTime.mjs';
import { stockholmMinute } from '../lib/sweTime.mjs';
import { BAG_PREF_EVENT, loadBagPref, storeBagPref } from '../lib/bagPref';
import { securityExplanation } from '../lib/gatePlanText';
import { isMyFlight, loadMyFlight, MY_FLIGHT_EVENT, storeMyFlight, type MyFlight } from '../lib/myFlight';
import { flightStatus, translator, useLang, type Lang } from '../lib/i18n';
import { flightPickupLink } from '../lib/pickupSpots.mjs';
import { colors, emptyState, fonts, labelStyle } from './styles';

const AIRPORT_KEY = 'alltiditid:flygplats';
/** Appen frågar var 2:a minut; servern hämtar från Swedavia högst var 10:e. */
const REFRESH_MS = 120_000;
const CLOCK_TICK_MS = 15_000;

function loadAirport(initial?: string): string {
  if (initial && airportByIata(initial)) return initial.toUpperCase();
  try {
    const saved = window.localStorage.getItem(AIRPORT_KEY);
    if (saved && airportByIata(saved)) return saved;
  } catch {
    // Ingen lagring: Arlanda.
  }
  return 'ARN';
}

function clock(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' });
}

/** "om 25 min" upp till en timme, annars inget (klockslaget räcker). */
function countdown(f: Flight, now: number, lang: Lang): string {
  const at = parseLocal(f.expectedAt);
  if (at === null || f.status === 'cancelled' || f.done) return '';
  const m = Math.floor((at - now) / 60000);
  if (m < 0 || m > 60) return '';
  const t = translator(lang);
  return m === 0 ? t('nu', 'now') : t(`om ${m} min`, `in ${m} min`);
}

type Props = {
  /** Flygplats att börja på, t.ex. från sökningen. */
  initialAirport?: string;
};

/**
 * Flygfliken: avgångar och ankomster på Swedavias flygplatser, och kötiderna i
 * säkerhetskontrollen på Arlanda, Landvetter och Bromma.
 */
/** Kötid som text: "Ingen kö" i stället för "0 min", som läses som ett fel. */
function queueLabel(minutes: number, t: (sv: string, en: string) => string, overflow?: boolean): string {
  // Kön når förbi Swedavias sensorer: tiden är för låg, så visa den som "minst".
  if (overflow) return t(`Minst ${Math.max(minutes, 1)} min`, `At least ${Math.max(minutes, 1)} min`);
  return minutes <= 0 ? t('Ingen kö', 'No queue') : `${minutes} min`;
}

/**
 * "T5" i stället för Swedavias "Terminal 5F" (kontroll F i terminal 5). Bokstaven behålls bara
 * när samma terminal har flera kontroller, så att de går att skilja åt (N10).
 */
function queueShortName(q: { name: string; terminal?: string; fastTrack?: boolean }, all: { name: string; terminal?: string; fastTrack?: boolean }[]): string {
  const short = q.name.replace(/^Terminal\s*/i, 'T');
  if (!q.terminal) return short;
  const sameTerminal = new Set(all.filter((o) => !o.fastTrack && o.terminal === q.terminal).map((o) => o.name));
  return sameTerminal.size > 1 ? short : `T${q.terminal}`;
}

export default function FlightView({ initialAirport }: Props) {
  const { lang, t } = useLang();
  // Flygplatssidan (/flyg/landvetter) renderas på servern med rätt flygplats i rubriken.
  const [airport, setAirport] = useState(initialAirport && airportByIata(initialAirport) ? initialAirport.toUpperCase() : 'ARN');
  const [direction, setDirection] = useState<BoardDirection>('departures');
  const [flights, setFlights] = useState<Flight[]>([]);
  // Gaten för varje flyg vid förra hämtningen, så att ett gatebyte kan visas.
  const gateMemory = useRef(new Map());
  const [queues, setQueues] = useState<SecurityQueue[]>([]);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [filter, setFilter] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [retryTick, setRetryTick] = useState(0);
  // Dagväljaren: null är tavlan för i dag (och i morgon), annars en dag upp till en vecka fram.
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const today = stockholmMinute(now).slice(0, 10);
  const day = futureFlightDay(pickedDay, today);
  const [ready, setReady] = useState(false);
  // "Övriga flygplatser": små svenska och Avinors 42 utanför Oslo, i en lista med sök i stället för i raden.
  const [othersOpen, setOthersOpen] = useState(false);
  const [othersQuery, setOthersQuery] = useState('');

  useEffect(() => {
    setAirport(loadAirport(initialAirport));
    setReady(true);
  }, [initialAirport]);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(AIRPORT_KEY, airport);
    } catch {
      // Valet gäller tills sidan laddas om.
    }
  }, [ready, airport]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    setLoading(true);
    setFlights([]);
    setOpenId(null);
    function load() {
      fetch(`/api/trafik?action=flights&airport=${airport}&direction=${direction}${day ? `&date=${day}` : ''}`)
        .then(async (res) => ({ ok: res.ok, data: await res.json() }))
        .then(({ ok, data }) => {
          if (!active) return;
          if (!ok && !Array.isArray(data.flights)) {
            // Egen text, aldrig serverns feltext rakt av (UX-revisionen, fynd 3).
            setError(t('Flygen gick inte att hämta just nu.', 'The flights could not be loaded right now.'));
          } else {
            // Gatebytet syns i tio minuter ("Gate F9, var F4"), som spårbyten på tavlan.
            const list: Flight[] = Array.isArray(data.flights) ? data.flights : [];
            const marked = markTrackChanges(gateMemory.current, list.map((x) => ({ ...x, track: x.gate || '' })), Date.now()) as (Flight & { track?: string; previousTrack?: string })[];
            setFlights(marked.map(({ track: _t, previousTrack, ...x }) => (previousTrack && x.gate ? { ...x, previousGate: previousTrack } : x)));
            setUpdatedAt(data.updatedAt || null);
            setStale(Boolean(data.stale));
            setError(null);
          }
          setLoading(false);
        })
        .catch(() => {
          if (!active) return;
          setError(t('Flygen gick inte att hämta just nu. Kontrollera uppkopplingen.', 'The flights could not be loaded right now. Check your connection.'));
          setLoading(false);
        });
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [ready, airport, direction, retryTick, day]);

  const hasQueues = Boolean(airportByIata(airport)?.waitTimes);
  useEffect(() => {
    if (!ready || !hasQueues || direction !== 'departures') {
      setQueues([]);
      return;
    }
    let active = true;
    function load() {
      fetch(`/api/trafik?action=waittimes&airport=${airport}`)
        .then((res) => res.json())
        .then((data) => active && setQueues(Array.isArray(data.queues) ? data.queues : []))
        .catch(() => active && setQueues([]));
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [ready, airport, direction, hasQueues]);

  const shown = useMemo(() => {
    // Listan står i tidsordning, som på flygplatsens tavlor. Flyg som har lyft står kvar
    // nedtonade på sin plats (överst) tills de försvinner 15 minuter efter avgång. Att lägga
    // dem sist gjorde att ett försenat flyg från 16:30 hamnade under kvällens sista avgångar.
    return filter.trim() ? flights.filter((f) => flightMatches(f, filter)) : flights;
  }, [flights, filter]);

  const airportObj = airportByIata(airport)!;
  const arrivals = direction === 'arrivals';

  return (
    <section id="flygtavla" aria-labelledby="flyg-rubrik" style={{ marginBottom: '26px' }}>
      <div
        role="group"
        aria-label={t('Flygplats', 'Airport')}
        className="chip-scroll"
        style={{ display: 'flex', gap: '2px 18px', marginBottom: '14px', overflowX: 'auto', paddingBottom: '2px' }}
      >
        {AIRPORTS.filter((a) => !a.more || a.iata === airport).map((a) => {
          const active = a.iata === airport;
          return (
            <button
              key={a.iata}
              type="button"
              aria-pressed={active}
              onClick={() => setAirport(a.iata)}
              // Flygplatserna som text, vald med ett streck under: inga knappar som konkurrerar med listan.
              style={{
                minHeight: '44px',
                padding: '0',
                border: 'none',
                borderRadius: 0,
                backgroundColor: 'transparent',
                color: active ? colors.text : colors.textDim,
                boxShadow: active ? `inset 0 -2px 0 ${colors.text}` : 'none',
                fontFamily: 'inherit',
                fontSize: 'var(--fs-3)',
                fontWeight: active ? 800 : 700,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              {a.short}
            </button>
          );
        })}
        <button
          type="button"
          aria-expanded={othersOpen}
          aria-controls="ovriga-flygplatser"
          onClick={() => setOthersOpen((o) => !o)}
          style={{
            minHeight: '44px',
            padding: '0',
            border: 'none',
            borderRadius: 0,
            backgroundColor: 'transparent',
            color: othersOpen ? colors.text : colors.textDim,
            boxShadow: othersOpen ? `inset 0 -2px 0 ${colors.text}` : 'none',
            fontFamily: 'inherit',
            fontSize: 'var(--fs-3)',
            fontWeight: 700,
            cursor: 'pointer',
            flexShrink: 0,
            whiteSpace: 'nowrap',
          }}
        >
          {t('Övriga flygplatser', 'Other airports')} <span aria-hidden="true">{othersOpen ? '–' : '+'}</span>
        </button>
      </div>

      {othersOpen ? (
        <div
          id="ovriga-flygplatser"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOthersOpen(false);
          }}
          style={{ borderTop: `2px solid ${colors.text}`, paddingTop: '10px', marginBottom: '18px' }}
        >
          <input
            spellCheck={false}
            type="search"
            autoFocus
            value={othersQuery}
            onChange={(e) => setOthersQuery(e.target.value)}
            placeholder={t('Stad, flygplats eller kod (t.ex. Mora)', 'City, airport or code (e.g. Mora)')}
            aria-label={t('Sök bland övriga flygplatser', 'Search other airports')}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              minHeight: '44px',
              padding: '0 12px',
              borderRadius: 'var(--radius-control)',
              border: `1px solid ${colors.borderStrong}`,
              backgroundColor: colors.surface,
              color: colors.text,
              fontSize: 'var(--fs-3)',
              marginBottom: '6px',
            }}
          />
          {(() => {
            const list = otherAirports(othersQuery);
            const links = linkAirports(othersQuery);
            if (!list.length && !links.length) {
              return (
                <p style={{ margin: '8px 0 0', color: colors.textDim, fontSize: 'var(--fs-2)' }}>
                  {t('Ingen flygplats med det namnet. De större svenska och Oslo finns i raden ovanför.', 'No airport by that name. The larger Swedish ones and Oslo are in the row above.')}
                </p>
              );
            }
            const groups: { title: string; airports?: Airport[]; links?: LinkAirport[] }[] = [
              { title: t('Sverige', 'Sweden'), airports: list.filter((a) => a.source === 'hub').sort((a, b) => a.short.localeCompare(b.short, 'sv')) },
              { title: t('Sverige · tavlan finns hos flygplatsen', "Sweden · on the airport's own site"), links },
              { title: t('Norge · flygdata från Avinor', 'Norway · flight data from Avinor'), airports: list.filter((a) => a.source !== 'hub') },
            ].filter((g) => (g.airports || g.links || []).length);
            return (
              <div style={{ maxHeight: '320px', overflowY: 'auto' }}>
              {groups.map((g) => (
              <React.Fragment key={g.title}>
              <h2 style={{ ...labelStyle, margin: '10px 0 2px' }}>{g.title}</h2>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {(g.links || []).map((a) => (
                  <li key={a.iata} style={{ borderBottom: `1px solid ${colors.border}` }}>
                    <a
                      href={a.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', color: colors.text, fontSize: 'var(--fs-3)', fontWeight: 700, textDecoration: 'none' }}
                    >
                      <span style={{ flex: '1 1 auto' }}>{a.short}</span>
                      <span style={{ color: colors.textDim, fontWeight: 400, fontSize: 'var(--fs-2)' }}>
                        {a.iata} <span aria-hidden="true">↗</span>
                        <span className="sr-only">{t('öppnas i en ny flik', 'opens in a new tab')}</span>
                      </span>
                    </a>
                  </li>
                ))}
                {(g.airports || []).map((a) => (
                  <li key={a.iata} style={{ borderBottom: `1px solid ${colors.border}` }}>
                    <button
                      type="button"
                      onClick={() => {
                        setAirport(a.iata);
                        setOthersOpen(false);
                        setOthersQuery('');
                      }}
                      style={{
                        display: 'flex',
                        width: '100%',
                        alignItems: 'center',
                        gap: '10px',
                        minHeight: '44px',
                        padding: '0',
                        border: 'none',
                        borderRadius: 0,
                        backgroundColor: 'transparent',
                        color: colors.text,
                        fontFamily: 'inherit',
                        fontSize: 'var(--fs-3)',
                        fontWeight: a.iata === airport ? 800 : 700,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <span style={{ flex: '1 1 auto' }}>{a.short}</span>
                      <span style={{ color: colors.textDim, fontWeight: 400, fontSize: 'var(--fs-2)' }}>
                        {a.name !== a.short ? `${a.name} · ` : ''}
                        {a.iata}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              </React.Fragment>
              ))}
              </div>
            );
          })()}
          <p style={{ margin: '8px 0 0', color: colors.textDim, fontSize: 'var(--fs-2)' }}>
            {t('Danmark och Finland kommer när deras flygplatser ger oss tillgång till tavlorna.', 'Denmark and Finland will follow once their airports give us access to their boards.')}
          </p>
        </div>
      ) : null}

      {/* Samma överrad som tavlan: "Avgångar · 11:52 · var 10 min". */}
      <span style={{ ...labelStyle, display: 'block', marginBottom: '4px' }}>
        {arrivals ? t('Ankomster', 'Arrivals') : t('Avgångar', 'Departures')}
        {updatedAt ? (
          <span style={{ color: stale ? colors.amber : undefined, letterSpacing: '0.04em' }}>
            {' · '}
            {stale ? `${t('senast hämtad', 'last fetched')} ` : ''}
            {clock(updatedAt)} · {t('var 10 min', 'every 10 min')}
          </span>
        ) : null}
      </span>
      <h1 id="flyg-rubrik" style={{ fontSize: 'var(--fs-5)', fontStretch: 'var(--stretch-head)', fontWeight: 800, lineHeight: 1.05, margin: '0 0 12px', color: colors.text }}>
        {airportObj.name}
      </h1>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 8px', alignItems: 'center', marginBottom: '10px' }}>
        <DirectionToggle direction={direction} onChange={setDirection} />
        <input
          spellCheck={false}
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t('Flightnummer, stad eller flygplats (t.ex. CPH)', 'Flight number, city or airport (e.g. CPH)')}
          aria-label={t('Filtrera på flightnummer, stad, flygplats eller flygbolag', 'Filter by flight number, city, airport or airline')}
          style={{
            flex: '1 1 160px',
            minHeight: '44px',
            padding: '0 12px',
            borderRadius: 'var(--radius-control)',
            border: `1px solid ${colors.borderStrong}`,
            backgroundColor: colors.surface,
            color: colors.text,
            fontSize: 'var(--fs-3)',
          }}
        />
      </div>

      <div
        role="group"
        aria-label={t('Dag', 'Day')}
        className="chip-scroll"
        style={{ display: 'flex', gap: '2px 16px', marginBottom: '10px', overflowX: 'auto', paddingBottom: '2px' }}
      >
        {flightDays(today).map((d) => {
          const active = (day || today) === d;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={active}
              aria-label={d === today ? undefined : dayHeading(d, today, lang)}
              onClick={() => setPickedDay(d === today ? null : d)}
              style={{
                minHeight: '44px',
                padding: '0',
                border: 'none',
                borderRadius: 0,
                backgroundColor: 'transparent',
                color: active ? colors.text : colors.textDim,
                boxShadow: active ? `inset 0 -2px 0 ${colors.text}` : 'none',
                fontFamily: 'inherit',
                fontSize: 'var(--fs-2)',
                fontWeight: active ? 800 : 700,
                cursor: 'pointer',
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              {dayChip(d, today, lang)}
            </button>
          );
        })}
      </div>

      {queues.length ? (
        <div
          aria-label={t('Kötider i säkerhetskontrollen', 'Security queue times')}
          style={{
            // Under ett streck, som resten av appen: ingen ruta.
            marginBottom: '12px',
            padding: '2px 0 0',
            borderTop: `1px solid ${colors.text}`,
            backgroundColor: 'transparent',
          }}
        >
          {/* Hopfälld som standard: tavlan är det man oftast är ute efter. Raden visar väntetiden nu. */}
          <button
            type="button"
            aria-expanded={securityOpen}
            onClick={() => setSecurityOpen(!securityOpen)}
            style={{
              display: 'flex',
              width: '100%',
              alignItems: 'center',
              gap: '8px',
              minHeight: '44px',
              padding: 0,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: colors.text,
              fontSize: 'var(--fs-2)',
              textAlign: 'left',
            }}
          >
            <span style={{ fontWeight: 700, color: colors.textDim, whiteSpace: 'nowrap' }}>{t('Säkerhet', 'Security')}</span>
            {/* Bryter rad hellre än att klippa "T4 In…" (N10). */}
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', gap: '0 12px' }}>
              {queues
                .filter((q) => !q.fastTrack)
                .map((q) => (
                  <span key={q.name} style={{ whiteSpace: 'nowrap' }}>
                    {queueShortName(q, queues)}{' '}
                    <strong style={{ fontFamily: fonts.display, color: q.minutes >= 20 || q.overflow ? colors.amber : colors.text }}>{queueLabel(q.minutes, t, q.overflow)}</strong>
                  </span>
                ))}
            </span>
            <span aria-hidden="true" style={{ color: colors.textDim, transform: securityOpen ? 'rotate(180deg)' : 'none' }}>▾</span>
          </button>
          {securityOpen ? (
          <div style={{ marginTop: '10px' }}>
          <div style={{ fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.textDim, marginBottom: '8px' }}>
            {t('Väntetid nu', 'Current wait')}
          </div>
          {/* En rad per terminal: vanlig kö och FastTrack bredvid varandra, så att samma terminal inte syns två gånger. */}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--fs-2)' }}>
            {queues.some((q) => q.fastTrack) ? (
              <thead>
                <tr style={{ color: colors.textDim, fontSize: 'var(--fs-1)' }}>
                  <th scope="col" style={{ textAlign: 'left', fontWeight: 700, padding: '0 0 4px' }}>
                    <span className="sr-only">{t('Terminal', 'Terminal')}</span>
                  </th>
                  <th scope="col" style={{ textAlign: 'right', fontWeight: 700, padding: '0 0 4px' }}>
                    {t('Vanlig', 'Regular')}
                  </th>
                  <th scope="col" style={{ textAlign: 'right', fontWeight: 700, padding: '0 0 4px 16px' }}>
                    FastTrack
                  </th>
                </tr>
              </thead>
            ) : null}
            <tbody>
              {[...new Set(queues.map((q) => q.name))].map((name) => {
                const regular = queues.find((q) => q.name === name && !q.fastTrack);
                const fast = queues.find((q) => q.name === name && q.fastTrack);
                const cell = (q: typeof regular, pad: string) => (
                  <td style={{ textAlign: 'right', padding: pad, whiteSpace: 'nowrap' }}>
                    {q ? (
                      <strong style={{ fontFamily: fonts.display, color: q.minutes >= 20 || q.overflow ? colors.amber : colors.text }}>{queueLabel(q.minutes, t, q.overflow)}</strong>
                    ) : (
                      <span style={{ color: colors.textDim }}>–</span>
                    )}
                  </td>
                );
                return (
                  <tr key={name} style={{ borderTop: `1px solid ${colors.border}` }}>
                    <th scope="row" style={{ textAlign: 'left', fontWeight: 400, padding: '6px 0', color: colors.text }}>
                      {name}
                    </th>
                    {cell(regular, '6px 0')}
                    {queues.some((q) => q.fastTrack) ? cell(fast, '6px 0 6px 16px') : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <QueueForecast airport={airport} />
          </div>
          ) : null}
        </div>
      ) : null}

      {error && flights.length === 0 ? (
        <div role="alert" style={{ ...emptyState, color: colors.errorText, backgroundColor: colors.errorBg }}>
          <strong style={{ display: 'block' }}>{error}</strong>
          <span style={{ display: 'block', marginTop: '4px' }}>
            {t('Vi försöker igen automatiskt om två minuter.', 'We retry automatically in two minutes.')}
          </span>
          <button
            type="button"
            onClick={() => setRetryTick((n) => n + 1)}
            style={{ marginTop: '12px', minHeight: '44px', padding: '0 14px', border: `1px solid ${colors.borderStrong}`, borderRadius: 'var(--radius-control)', backgroundColor: colors.surface, color: colors.text, fontWeight: 700, cursor: 'pointer', font: 'inherit' }}
          >
            {t('Försök igen', 'Try again')}
          </button>
        </div>
      ) : loading && flights.length === 0 ? (
        // Hög som en skärm, så att texten under inte knuffas ned när listan kommer (layoutskift).
        <div style={{ ...emptyState, minHeight: '100svh' }}>{t('Hämtar flyg…', 'Loading flights…')}</div>
      ) : shown.length === 0 ? (
        <div style={emptyState}>
          {filter ? t('Inga flyg matchar filtret.', 'No flights match the filter.') : day ? t('Inga flyg den dagen.', 'No flights that day.') : t('Inga fler flyg i dag eller i morgon.', 'No more flights today or tomorrow.')}
        </div>
      ) : (
        // Samma radmönster som tavlan: tunna linjer mellan raderna, inga kort.
        <ul style={{ display: 'flex', flexDirection: 'column', listStyle: 'none', margin: 0, padding: 0, borderTop: `1px solid ${colors.text}` }}>
          {shown.map((f, i) => {
            // Tavlan visar i dag och i morgon: en rubrik där en ny dag börjar.
            const day = (f.expectedAt || f.scheduledAt || '').slice(0, 10);
            const prev = i > 0 ? (shown[i - 1].expectedAt || shown[i - 1].scheduledAt || '').slice(0, 10) : stockholmMinute(now).slice(0, 10);
            const heading = day !== prev ? dayHeading(day, stockholmMinute(now).slice(0, 10), lang) : '';
            return (
            <React.Fragment key={f.id}>
            {heading && (
              <li style={{ ...labelStyle, padding: '18px 0 8px', borderBottom: `1px solid ${colors.text}` }}>
                <h3 style={{ font: 'inherit', margin: 0 }}>{heading}</h3>
              </li>
            )}
            <FlightRow
              flight={f}
              arrivals={arrivals}
              now={now}
              open={openId === f.id}
              onToggle={() => setOpenId(openId === f.id ? null : f.id)}
              queues={queues.filter((q) => !f.terminal || !q.terminal || q.terminal === f.terminal)}
              airport={airport}
            />
            </React.Fragment>
            );
          })}
        </ul>
      )}

      <p style={{ fontSize: 'var(--fs-2)', color: colors.textDim, marginTop: '14px' }}>
        {airportByIata(airport)?.source === 'avinor' ? (
          <>
            {t('Flygdata från ', 'Flight data from ')}
            <a href="https://www.avinor.no" target="_blank" rel="noopener noreferrer" style={{ color: colors.accent }}>
              Avinor
            </a>
            {t(
              ' (Flydata fra Avinor). Kontrollera alltid tider och gate med ditt flygbolag.',
              ' (Flydata fra Avinor). Always check times and gate with your airline.'
            )}
          </>
        ) : airportObj.source === 'hub' ? (
          <HubNote airport={airportObj} flights={flights} />
        ) : (
          t(
            'Flyginformation från Swedavia. Kontrollera alltid tider och gate med ditt flygbolag.',
            'Flight information from Swedavia. Always check times and gate with your airline.'
          )
        )}
      </p>
    </section>
  );
}

/** Vad som är live och vad som är tidtabell på de små flygplatserna. Bara det som syns på tavlan förklaras. */
function HubNote({ airport, flights }: { airport: Airport; flights: Flight[] }) {
  const { t } = useLang();
  const hub = airportByIata(airport.hub)?.short || '';
  // "på Arlanda" men "i Luleå".
  const at = airport.hub === 'LLA' ? `i ${hub}` : `på ${hub}`;
  const source = timetableSource(airport.iata);
  const shows = (kind: Flight['planned']) => flights.some((f) => f.planned === kind);
  const airlines = [...new Map(flights.map((f) => [f.airlineIata, f])).values()].filter((f) => airlinePhone(f.airlineIata));
  return (
    <>
      {t(
        `Bara flygen till och från ${hub} visas. Förseningar och inställda flyg kommer från Swedavias tavla ${at}. `,
        `Only flights to and from ${hub} are shown. Delays and cancellations come from Swedavia's board at ${hub}. `
      )}
      {source ? (
        <>
          {shows('timetable') ? t('Planerad är tiden i ', 'Scheduled is the time in ') : t('Se också ', 'See also ')}
          <a href={source} target="_blank" rel="noopener noreferrer" style={{ color: colors.accent }}>
            {t('flygplatsens tidtabell', "the airport's timetable")}
          </a>
          {'. '}
        </>
      ) : null}
      {shows('estimated') ? t(`Beräknad räknar vi ut från tiden ${at} och flygtiden. `, `Estimated is worked out from the time at ${hub} and the flying time. `) : null}
      {shows('hub') ? t(`Ett streck betyder att tiden i ${airport.short} inte finns öppet. `, `A dash means the time at ${airport.short} is not public. `) : null}
      {t('Kontrollera din tid med flygbolaget', 'Check your time with the airline')}
      {airlines.map((f, i) => (
        <React.Fragment key={f.airlineIata}>
          {i ? ', ' : ': '}
          {f.airline}{' '}
          <a href={`tel:${airlinePhone(f.airlineIata).replace(/\D/g, '')}`} style={{ color: colors.accent, whiteSpace: 'nowrap' }}>
            {airlinePhone(f.airlineIata)}
          </a>
        </React.Fragment>
      ))}
      .
    </>
  );
}

/** Flyget på navet i andra änden av linjen, kort: "Landar 07:50 · +20", "Lyfte 09:18". */
function hubLine(f: Flight, arrivals: boolean, t: (sv: string, en: string) => string): string {
  const h = f.hub!;
  const verb = arrivals ? (h.done ? t('Lyfte', 'Departed') : t('Lyfter', 'Departs')) : h.done ? t('Landade', 'Landed') : t('Landar', 'Lands');
  return `${verb} ${h.time}${h.delayMinutes ? ` · +${h.delayMinutes}` : ''}`;
}

function FlightRow({
  flight: f,
  arrivals,
  now,
  open,
  onToggle,
  queues,
  airport,
}: {
  flight: Flight;
  arrivals: boolean;
  now: number;
  open: boolean;
  onToggle: () => void;
  queues: SecurityQueue[];
  airport: string;
}) {
  const { lang, t } = useLang();
  const cancelled = f.status === 'cancelled';
  const delayed = f.status === 'delayed';
  const left = f.planned ? '' : countdown(f, now, lang);
  const statusText = flightStatus(lang === 'en' && f.statusTextEn ? f.statusTextEn : f.statusText, lang);
  const where = !arrivals && f.gate
    ? `Gate ${f.gate}${f.previousGate ? ` (${t('ny', 'new')}, ${t('var', 'was')} ${f.previousGate})` : ''}`
    : arrivals && f.belt
    ? `${t('Band', 'Belt')} ${f.belt}`
    : '';
  // Kötiden nu gäller bara om flyget går inom tre timmar; senare säger "Brukar vara" mer.
  const departsAt = parseLocal(f.expectedAt);
  const soon = departsAt !== null && departsAt - now < 3 * 3600_000;
  const queueNow = soon ? queueNowFor(queues, f.terminal) : null;
  // Längre fram: den typiska kötiden ("Brukar vara") för terminalen timmen före avgång.
  const [typical, setTypical] = useState<number | null>(null);
  const day = (f.expectedAt || f.scheduledAt || '').slice(0, 10);
  const needTypical = open && !arrivals && !soon && queues.length > 0 && Boolean(day);
  useEffect(() => {
    if (!needTypical) return;
    let active = true;
    fetch(`/api/trafik?action=queueforecast&airport=${airport}&date=${day}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => active && setTypical(typicalQueueFor(d, f)))
      .catch(() => active && setTypical(null));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needTypical, airport, day, f.terminal]);
  const usingTypical = queueNow === null && !soon && typical !== null;
  const [bags, setBags] = useState(false);
  useEffect(() => {
    const sync = () => setBags(loadBagPref());
    sync();
    window.addEventListener(BAG_PREF_EVENT, sync);
    return () => window.removeEventListener(BAG_PREF_EVENT, sync);
  }, []);
  // Små flygplatser (planned): varken gate eller säker avgångstid, så ingen plan för security.
  const plan = arrivals || f.planned ? null : gatePlan(f, airport, queueNow ?? (usingTypical ? typical : null), { bags });
  const nowLocal = stockholmMinute(now);
  // Med väska: lämna den först. Har inlämningen redan stängt säger kortet det.
  const bagsFirst = Boolean(plan?.atBagDropAt && nowLocal <= plan.atBagDropAt);
  const bagsMissed = Boolean(plan?.atBagDropAt && nowLocal > plan.atBagDropAt);
  // För sent för planen? Då säger kortet det i stället för en tid som redan passerat (UX-revisionen, fynd 1).
  const stage = gateStage(f, plan, stockholmMinute(now));
  // Gaten stängd och avgångstiden passerad: flyget räknas som avgånget, nedtonat.
  const gone = !arrivals && !f.done && !cancelled && stage === 'closed' && departsAt !== null && departsAt <= now;
  const [mine, setMine] = useState<MyFlight | null>(null);
  useEffect(() => {
    const sync = () => setMine(loadMyFlight());
    sync();
    window.addEventListener(MY_FLIGHT_EVENT, sync);
    return () => window.removeEventListener(MY_FLIGHT_EVENT, sync);
  }, []);
  const saved = isMyFlight(mine, airport, f.flightId, f.scheduledAt);
  const hubLate = Boolean(f.hub?.delayMinutes) && !cancelled;
  const statusLine = cancelled
    ? t('Inställt', 'Cancelled')
    : f.hub
    ? // Händer något på navet, eller är tiden här okänd, säger raden det. Annars varifrån tiden kommer.
      hubLate || f.hub.done || f.planned === 'hub'
      ? hubLine(f, arrivals, t)
      : f.planned === 'estimated'
      ? t('Beräknad', 'Estimated')
      : t('Planerad', 'Scheduled')
    : gone
    ? t('Gate stängd', 'Gate closed')
    : f.done
    ? // Har flyget gått säger raden det, med när, i stället för "Ny tid".
      `${arrivals ? t('Landade', 'Landed') : t('Lyfte', 'Departed')} ${f.expectedAt.slice(11, 16)}${
        delayed ? ` · +${f.delayMinutes}` : ''
      }`
    : delayed
    ? `${t('Ny tid', 'New time')} ${f.newTime} · +${f.delayMinutes}`
    : stage === 'closed'
    ? t('Gate stängd', 'Gate closed')
    : flightStatus(lang === 'en' && f.gateTextEn ? f.gateTextEn : f.gateText, lang) || statusText || (plan ? `${t('Boarding ca', 'Boarding ~')} ${plan.boarding}` : left);

  // Status och anmärkningar utan upprepning ("Startat" och "Startat 17:40" blir en rad).
  const notes = [...(statusText && statusText !== statusLine ? [statusText] : []), ...(f.remarks || [])].filter(
    (n, i, all) => all.indexOf(n) === i && !all.some((o) => o !== n && o.startsWith(n))
  );
  // Högst en tid i Status: flygplatsen skriver ibland "Beräknad 12:45" och "Försenad till 12:35" om
  // samma flyg. Den som stämmer med raden får stå; annars den första. En stängd gate behöver ingen tid (N6).
  const clockIn = (n: string) => (/\b(\d{1,2})[:.](\d{2})\b/.exec(n) || []).slice(1, 3).map((x, i) => (i === 0 ? x.padStart(2, '0') : x)).join(':');
  const timed = notes.filter((n) => clockIn(n));
  if (gone || stage === 'closed' || new Set(timed.map(clockIn)).size > 1) {
    const keep = gone || stage === 'closed' ? null : timed.find((n) => clockIn(n) === f.newTime) || timed[0];
    for (const n of timed) if (n !== keep) notes.splice(notes.indexOf(n), 1);
  }
  // "Gate stängd" står redan i rutan ovanför.
  if (stage === 'closed') for (const n of [...notes]) if (/^(gate(n)?\s+(är\s+)?stäng|gate\s+clos)/i.test(n)) notes.splice(notes.indexOf(n), 1);
  // Säkerhetskontrollen per terminal: "Terminal 5F: 5 min · FastTrack 0 min".
  const queueText = [...new Set(queues.map((q) => q.name))]
    .map((name) => {
      const regular = queues.find((q) => q.name === name && !q.fastTrack);
      const fast = queues.find((q) => q.name === name && q.fastTrack);
      return `${name}: ${[regular ? queueLabel(regular.minutes, t, regular.overflow) : '', fast ? `FastTrack ${queueLabel(fast.minutes, t, fast.overflow)}` : '']
        .filter(Boolean)
        .join(' · ')}`;
    })
    .join(', ');
  const details: [string, string][] = [];
  if (plan && stage === 'ok') {
    details.push([t('Boarding', 'Boarding'), `${t('ca', '~')} ${plan.boarding}`]);
    details.push([t('Gaten stänger', 'Gate closes'), `${t('ca', '~')} ${plan.gateCloses}`]);
    if (plan.bags) details.push([t('Bagaget stänger', 'Bag drop closes'), `${t('ca', '~')} ${plan.bagDropCloses}`]);
    if (plan.passport) details.push([t('Passkontroll', 'Passport control'), t('Ja, utanför Schengen', 'Yes, outside Schengen')]);
  }
  if (f.hub) {
    const here = airportByIata(airport)?.short || '';
    details.push([
      arrivals ? t(`Framme i ${here}`, `Arrives in ${here}`) : t(`Från ${here}`, `Leaves ${here}`),
      f.planned === 'timetable'
        ? t(`${f.scheduledTime} enligt tidtabellen`, `${f.scheduledTime} by the timetable`)
        : f.planned === 'estimated'
        ? t(`ca ${f.scheduledTime}, räknat från ${f.hub.name}`, `about ${f.scheduledTime}, worked out from ${f.hub.name}`)
        : [t(`Fråga ${f.airline || 'flygbolaget'}`, `Ask ${f.airline || 'the airline'}`), airlinePhone(f.airlineIata)].filter(Boolean).join(', '),
    ]);
    if (!cancelled) {
      details.push([
        f.hub.name,
        [
          hubLine(f, arrivals, t).split(' · ')[0],
          hubLate ? t(`${f.hub.delayMinutes} min sent`, `${f.hub.delayMinutes} min late`) : '',
          f.hub.terminal ? `Terminal\u00a0${f.hub.terminal}` : '',
          arrivals && f.hub.gate ? `Gate\u00a0${f.hub.gate}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      ]);
    }
  }
  if (f.via?.length) details.push([t('Via', 'Via'), f.via.join(', ')]);
  if (notes.length) details.push([t('Status', 'Status'), notes.join(' · ')]);
  if (left && statusLine !== left) details.push([arrivals ? t('Landar', 'Lands') : t('Avgår', 'Departs'), left]);
  // Inställt: incheckning och kö hjälper ingen. Säg vad man gör (granskningen varv två, punkt 3).
  if (cancelled && !arrivals) details.push([t('Inställt', 'Cancelled'), t('Flygbolaget bokar om dig. Kolla deras app eller sms.', 'The airline rebooks you. Check their app or texts.')]);
  if (!arrivals && !cancelled && f.checkIn) details.push([t('Incheckning', 'Check-in'), `${t('Disk', 'Desk')} ${f.checkIn.replace(/(\d)\s*-\s*(\d)/g, '$1–$2')}`]);
  // Kötiden i säkerheten visas i raden ovanför tavlan och i förklaringen, inte en tredje gång här.
  if (!arrivals && !cancelled && queueText && !plan) details.push([t('Säkerhetskontroll nu', 'Security now'), queueText]);
  const pickupHref = arrivals && !f.planned && !cancelled && !f.done ? flightPickupLink({ flightId: f.flightId, airport, scheduledAt: f.scheduledAt }, '') : null;
  if (f.codeshare?.length) details.push([t('Även som', 'Also as'), f.codeshare.join(', ')]);

  return (
    <li style={open ? { backgroundColor: colors.accentTint } : undefined}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '12px 14px',
          minHeight: '64px',
          border: 'none',
          borderBottom: open ? 'none' : `1px solid ${colors.border}`,
          borderRadius: 0,
          backgroundColor: open ? 'transparent' : colors.surface,
          color: colors.text,
          textAlign: 'left',
          cursor: 'pointer',
          font: 'inherit',
        }}
        className={f.done || gone ? 'row-unreachable' : undefined}
      >
        <span
          style={{
            flexShrink: 0,
            minWidth: '64px',
            padding: '4px 6px',
            boxSizing: 'border-box',
            borderRadius: 'var(--radius-badge)',
            // Samma bricka som linjen på tavlan: kontur i bläck, rosa för mitt flyg, grå när flyget är inställt.
            border: `1.5px solid ${cancelled ? colors.borderStrong : saved ? 'var(--rose)' : colors.badgeBorder}`,
            backgroundColor: cancelled ? colors.surfaceRaised : saved ? 'var(--rose)' : colors.badgeBg,
            color: cancelled ? colors.textDim : saved ? 'var(--rose-ink)' : colors.badgeText,
            fontFamily: fonts.display,
            fontWeight: 800,
            fontSize: 'var(--fs-2)',
            textAlign: 'center',
            whiteSpace: 'nowrap',
          }}
        >
          {f.flightId}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span
            style={{
              display: 'block',
              fontSize: 'var(--fs-3)',
              fontWeight: 700,
              color: cancelled ? colors.textDim : colors.text,
              textDecoration: cancelled ? 'line-through' : 'none',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {arrivals ? `${t('Från', 'From')} ` : ''}
            {f.place || f.flightId}
          </span>
          {/* En bricka per rad (flightnumret). Terminal och gate som text, flygbolaget på egen rad, aldrig avklippt. */}
          <span style={{ display: 'block', fontSize: 'var(--fs-2)', color: colors.text, fontWeight: 700, marginTop: '2px', overflowWrap: 'anywhere' }}>
            {[f.terminal ? `T${f.terminal}` : '', where].filter(Boolean).join(' · ')}
          </span>
          {shortAirline(f.airline) ? (
            <span style={{ display: 'block', fontSize: 'var(--fs-2)', color: colors.textDim, overflowWrap: 'anywhere' }}>{shortAirline(f.airline)}</span>
          ) : null}
        </span>
        <span style={{ flexShrink: 0, textAlign: 'right' }}>
          <span
            style={{
              display: 'block',
              fontFamily: fonts.display,
              fontSize: 'var(--fs-5)',
              fontWeight: 800,
              letterSpacing: '-0.015em',
              color: cancelled ? colors.textDim : colors.text,
              textDecoration: cancelled ? 'line-through' : 'none',
            }}
          >
            {/* Okänd tid i orten: ett streck, så att Arlandas tid aldrig läses som avgången här. */}
            {f.planned === 'hub' ? <span aria-label={t('Tid saknas', 'No time')}>–</span> : f.planned === 'estimated' ? <><span style={{ fontSize: 'var(--fs-2)' }}>{t('ca', '~')} </span>{f.scheduledTime}</> : f.scheduledTime}
          </span>
          {statusLine ? (
            <span
              style={{
                display: 'block',
                fontSize: 'var(--fs-2)',
                fontWeight: cancelled || ((delayed || hubLate) && !f.done) ? 700 : 400,
                color: cancelled ? colors.cancelledText : (delayed || hubLate) && !f.done ? colors.amber : colors.textDim,
                whiteSpace: 'nowrap',
              }}
            >
              {statusLine}
            </span>
          ) : null}
        </span>
      </button>

      {open ? (
        // Utfälld rad blir ett eget kort (samma tonade bakgrund som raden): först svaret, när du ska
        // vara vid säkerheten, sedan fakta som etikett och värde, sist knappen över hela bredden.
        <div style={{ padding: '0 14px 16px', borderBottom: `1px solid ${colors.border}`, fontSize: 'var(--fs-2)', lineHeight: 1.45 }}>
          {plan && stage !== 'ok' ? (
            <div style={{ padding: '12px 0 14px', borderTop: `1px solid ${colors.border}` }}>
              <div style={labelStyle}>{stage === 'closed' ? t('Gaten är stängd', 'The gate is closed') : t('Tiden för säkerhetskontrollen har passerat', 'Security time has passed')}</div>
              <div style={{ fontFamily: fonts.display, fontStretch: 'var(--stretch-head)', fontSize: 'var(--fs-5)', fontWeight: 800, lineHeight: 1.15, marginTop: '4px', color: colors.text }}>
                {stage === 'closed'
                  ? t('Fråga flygbolaget om du inte hunnit fram', 'Ask the airline if you have not made it')
                  : f.gate
                  ? t(`Gå direkt till gate ${f.gate}`, `Go straight to gate ${f.gate}`)
                  : t('Gå direkt till gaten', 'Go straight to the gate')}
              </div>
              <div style={{ color: colors.textDim, marginTop: '4px', fontSize: 'var(--fs-2)' }}>
                {stage === 'closed'
                  ? gateClosedByAirport(f)
                    ? t('Flygplatsen anger att gaten är stängd.', 'The airport says the gate is closed.')
                    : t(`Gaten stängde ca ${plan.gateCloses}.`, `The gate closed around ${plan.gateCloses}.`)
                  : t(`Gaten stänger ca ${plan.gateCloses}. Uppskattat.`, `The gate closes around ${plan.gateCloses}. Estimated.`)}
              </div>
            </div>
          ) : plan ? (
            <div style={{ padding: '12px 0 14px', borderTop: `1px solid ${colors.border}` }}>
              <div style={labelStyle}>{bagsFirst ? t('Lämna väskan senast', 'Drop your bag by') : t('Var vid security senast', 'Be at security by')}</div>
              <div style={{ fontFamily: fonts.display, fontStretch: 'var(--stretch-head)', fontSize: 'var(--fs-6)', fontWeight: 800, lineHeight: 1.05, marginTop: '4px', fontVariantNumeric: 'tabular-nums', color: colors.text }}>
                {bagsFirst ? plan.atBagDrop : plan.atSecurity}
              </div>
              {bagsFirst ? (
                <div style={{ color: colors.text, marginTop: '4px', fontSize: 'var(--fs-2)', fontWeight: 700 }}>
                  {t(`Sedan vid security senast ${plan.atSecurity}.`, `Then at security by ${plan.atSecurity}.`)}
                </div>
              ) : bagsMissed ? (
                <div role="status" style={{ color: colors.amber, marginTop: '4px', fontSize: 'var(--fs-2)', fontWeight: 700 }}>
                  {t(`Bagageinlämningen stänger ca ${plan.bagDropCloses}. Fråga flygbolaget om du hinner.`, `Bag drop closes around ${plan.bagDropCloses}. Ask the airline if you can make it.`)}
                </div>
              ) : null}
              <div style={{ color: colors.textDim, marginTop: '4px', fontSize: 'var(--fs-2)' }}>
                {securityExplanation(plan, usingTypical, t, t('Kötiden: se Brukar vara.', 'Queue: see Usually.'))}
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', marginTop: '8px', color: colors.text, fontSize: 'var(--fs-3)', fontWeight: 700, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={bags}
                  onChange={(e) => storeBagPref(e.target.checked)}
                  style={{ width: '22px', height: '22px', margin: 0, accentColor: 'var(--c-text)' }}
                />
                {t('Jag ska checka in väska', "I'm checking a bag")}
              </label>
            </div>
          ) : null}
          {details.length ? (
            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'auto 1fr',
                columnGap: '16px',
                rowGap: '6px',
                margin: 0,
                padding: '12px 0 0',
                borderTop: `1px solid ${colors.border}`,
              }}
            >
              {details.map(([label, value]) => (
                <React.Fragment key={label}>
                  <dt style={{ color: colors.textDim }}>{label}</dt>
                  <dd style={{ margin: 0, color: colors.text, fontWeight: 700 }}>{value}</dd>
                </React.Fragment>
              ))}
            </dl>
          ) : null}
          {pickupHref ? (
            <a
              href={pickupHref}
              className="row-link"
              style={{ display: 'flex', alignItems: 'center', minHeight: '48px', marginTop: '10px', color: colors.text, fontSize: 'var(--fs-3)', fontWeight: 700 }}
            >
              {t('Ska du hämta någon? Se när du ska åka →', 'Picking someone up? See when to leave →')}
            </a>
          ) : null}
          {plan ? (
            <>
              <button
                type="button"
                aria-pressed={saved}
                onClick={() => storeMyFlight(saved ? null : { airport, flightId: f.flightId, scheduledAt: f.scheduledAt })}
                style={{
                  marginTop: '16px',
                  width: '100%',
                  minHeight: '48px',
                  padding: '0 14px',
                  borderRadius: 'var(--radius-control)',
                  border: `1px solid ${colors.text}`,
                  backgroundColor: saved ? 'transparent' : colors.text,
                  color: saved ? colors.text : colors.bg,
                  fontSize: 'var(--fs-3)',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {saved ? t('✓ Sparat under Min resa', '✓ Saved under My trip') : t('Spara som mitt flyg', 'Save as my flight')}
              </button>
              <div style={{ color: colors.textDim, marginTop: '6px', fontSize: 'var(--fs-2)', textAlign: 'center' }}>
                {saved
                  ? t('Tryck igen för att ta bort. Ligger kvar tills planet lyft.', 'Tap again to remove. Stays until the plane has left.')
                  : t('Hamnar under Min resa med gate och tider.', 'Goes under My trip with gate and times.')}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** Kända långa bolagsnamn i kort form, och bolagsformen bort: "Ryanair Ltd" → "Ryanair". */
const AIRLINE_SHORT: Record<string, string> = {
  'sas scandinavian airlines': 'SAS',
  'scandinavian airlines': 'SAS',
  'scandinavian airlines system': 'SAS',
  'norwegian air shuttle': 'Norwegian',
  'norwegian air sweden': 'Norwegian',
  'norwegian air international': 'Norwegian',
};
function shortAirline(name: string | undefined): string {
  const raw = String(name || '').trim();
  const low = raw.toLowerCase();
  const known = AIRLINE_SHORT[low];
  if (known) return known;
  if (low.startsWith('sas ')) return 'SAS';
  if (low.startsWith('norwegian ')) return 'Norwegian';
  return raw.replace(/\s+(ltd|limited|ab|asa|as|inc|plc|s\.?a\.?|gmbh)\.?$/i, '').trim();
}
