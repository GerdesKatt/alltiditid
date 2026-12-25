import React, { useEffect, useRef, useState } from 'react';
import { StarIcon } from './Icon';
import { track } from '../lib/track';
import { occupancyText } from '../lib/occupancy.mjs';
import VehicleMap from './VehicleMap';
import { buildArrivalMessage, pickupLink } from '../lib/arrivalMessage.mjs';
import { colors, fonts } from './styles';
import { arrivalAt, loadByte, storeByte, verdict } from '../lib/byte';
import type { Connection, SavedByte } from '../lib/byte';
import { hasOwnPage } from '../lib/trainStats.mjs';
import { matchConnection } from '../lib/transferMatch.mjs';
import { lineLabel, trackLabel, trainPosition, translator, useLang, type Lang } from '../lib/i18n';

type Part = { scheduled: string; estimated?: string; actual?: string; delay: number };
type Stop = {
  signature: string;
  name: string;
  arrival?: Part;
  departure?: Part;
  track?: string;
  /** Färdig text, t.ex. "Läge B" (turer). */
  trackText?: string;
  /** Hållplatsens id hos Trafiklab (turer). */
  areaId?: string;
  cancelled?: boolean;
  deviation?: string[];
  passed?: boolean;
  /** Hållplatsens läge (turer), för kartan. */
  lat?: number;
  lon?: number;
};
type Journey = {
  number: string;
  date?: string;
  product: string;
  operator?: string;
  from?: string;
  to?: string;
  position?: string;
  stops: Stop[];
  updatedAt?: string;
  /** Fordonets GPS-läge (turer): efter vilken hållplats, och hur långt kvar till nästa. */
  gps?: { lat: number; lon: number; at: number; after: number; fraction: number; metersToNext: number };
  /** Trängsel ombord just nu (GTFS Realtime, några län). */
  occupancy?: 'seats' | 'few' | 'full';
  /** Tåget står still ute på linjen (Trafikverket TrainPosition, fart 0). */
  standing?: boolean;
};

const REFRESH_MS = 60_000;

/** "300 m" eller "1,2 km" (engelska: "1.2 km"). */
function meters(m: number, lang: 'sv' | 'en'): string {
  if (m < 1000) return `${Math.max(50, Math.round(m / 50) * 50)} m`;
  const km = (Math.round(m / 100) / 10).toFixed(1);
  return `${lang === 'sv' ? km.replace('.', ',') : km} km`;
}

/** GPS-punktens klockslag i svensk tid, eller '' om tiden saknas. */
function gpsClock(seconds: number): string {
  if (!seconds) return '';
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' }).format(
    new Date(seconds * 1000)
  );
}

function stopAction(active: boolean): React.CSSProperties {
  return {
    minHeight: '44px',
    padding: '0 14px',
    borderRadius: 'var(--radius-control)',
    border: `1px solid ${active ? colors.accentStrong : colors.borderStrong}`,
    backgroundColor: active ? colors.accentStrong : colors.surface,
    color: active ? colors.onAccent : colors.text,
    fontSize: 'var(--fs-2)',
    fontWeight: 700,
    cursor: 'pointer',
  };
}
function timeCell(p: Part | undefined, label: string) {
  if (!p) return null;
  const shown = p.actual || p.estimated;
  const late = p.delay > 0;
  return (
    <span style={{ display: 'block', whiteSpace: 'nowrap' }}>
      <span className="sr-only">{label} </span>
      <span style={{ color: shown && shown !== p.scheduled ? colors.textDim : colors.text, textDecoration: shown && shown !== p.scheduled ? 'line-through' : 'none' }}>
        {p.scheduled}
      </span>
      {shown && shown !== p.scheduled ? (
        <span style={{ marginLeft: '6px', fontWeight: 700, color: late ? colors.amber : colors.okText }}>{shown}</span>
      ) : null}
    </span>
  );
}

/** Ett tågs hela resa: var tåget är nu och alla stationer med tider och spår. */
export default function TrainSheet({
  number,
  trip,
  onClose,
  onOpenStation,
  saved: trainSaved = false,
  onToggleSaved,
  pickByte = false,
  onByteSaved,
  offStation,
  onSetOff,
}: {
  /** Tågnummer (Trafikverket). Tomt när arket visar en tur. */
  number: string;
  /** En tur hos Trafiklab: buss, T-bana, spårvagn eller båt. */
  trip?: { id: string; date: string };
  onClose: () => void;
  /** Visar tavlan för en station på vägen. `areaId` finns för turer. */
  onOpenStation?: (name: string, areaId?: string) => void;
  /** Mitt tåg: sparat tåg överst på startsidan. */
  saved?: boolean;
  onToggleSaved?: () => void;
  /** Öppnad för att välja byte: visar en uppmaning och stänger när bytet är valt. */
  pickByte?: boolean;
  onByteSaved?: () => void;
  /** Stationen man kliver av på (Mitt tåg), och hur den ändras. */
  offStation?: string;
  onSetOff?: (name: string | null) => void;
}) {
  const { lang, t } = useLang();
  // Raden vars val (Byte här, Visa tavlan) är utfällda. Ett tåg i slinga har samma station två gånger.
  const [openStop, setOpenStop] = useState<string | null>(null);
  // Så många anslutningar visas innan "Visa fler".
  const [connLimit, setConnLimit] = useState(6);
  const sheetRef = useRef<HTMLElement>(null);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Bytet: stationen man byter på, anslutningarna därifrån och det valda bytet.
  const [byteStation, setByteStation] = useState<string | null>(null);
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [transfer, setTransfer] = useState(4);
  const [connError, setConnError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedByte | null>(null);
  // Målet man skriver in ("Fruängen"). När man börjat skriva hämtas linjernas hållplatser en gång.
  const [destQuery, setDestQuery] = useState('');
  const [wantStops, setWantStops] = useState(false);
  const [stopsReady, setStopsReady] = useState(false);

  useEffect(() => {
    setConnLimit(6);
    setDestQuery('');
    setWantStops(false);
  }, [byteStation]);
  useEffect(() => {
    if (destQuery.trim()) setWantStops(true);
  }, [destQuery]);
  // Bytet sparas per tåg (tågnummer) eller per tur (buss, T-bana, spårvagn, båt).
  const byteKey = trip ? `tur:${trip.id}` : number;
  useEffect(() => {
    const b = loadByte(byteKey);
    setSaved(b);
    setByteStation(null);
  }, [byteKey]);

  // Anslutningarna hämtas för stationen man tittar på, annars för det sparade bytet.
  const connStation = byteStation || saved?.station || null;
  const byteStop = journey?.stops.find((st) => st.name === connStation);
  const byteArrival = journey && byteStop ? arrivalAt(journey, byteStop) : '';

  // Anslutningarna hämtas om när tågets väntade ankomst ändras.
  useEffect(() => {
    if (!connStation || !byteArrival) {
      setConnections(null);
      return;
    }
    let active = true;
    setConnError(null);
    // Hållplatserna hämtas ovanpå listan som redan visas, så den blinkar inte bort.
    if (!wantStops) setConnections(null);
    setStopsReady(false);
    fetch(
      `/api/trafik?action=connections&station=${encodeURIComponent(connStation)}&arrival=${encodeURIComponent(
        byteArrival
      )}&train=${encodeURIComponent(number)}${wantStops ? '&stops=1' : ''}`
    )
      .then(async (res) => ({ ok: res.ok, data: await res.json() }))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setConnError(t(data.error || 'Kunde inte hämta anslutningarna.', 'Could not load connections.'));
          setConnections([]);
          return;
        }
        setTransfer(Number(data.transfer) || 4);
        setConnections(Array.isArray(data.departures) ? data.departures : []);
        setStopsReady(Boolean(data.stops));
      })
      .catch(() => active && setConnError(t('Kunde inte hämta anslutningarna.', 'Could not load connections.')))
      .finally(() => active && wantStops && setStopsReady(true));
    return () => {
      active = false;
    };
  }, [connStation, byteArrival, number, wantStops]);

  const savedConn =
    saved && connections
      ? connections.find((c) => c.line === saved.line && c.scheduledTime === saved.scheduledTime) || null
      : null;

  // Fokus går tillbaka till knappen som öppnade bladet när det stängs.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (before && document.contains(before)) before.focus?.({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    sheetRef.current?.focus({ preventScroll: true });
  }, [number]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setJourney(null);
    setError(null);
    function load() {
      fetch(
        trip
          ? `/api/trafik?action=trip&id=${encodeURIComponent(trip.id)}&date=${encodeURIComponent(trip.date)}`
          : `/api/trafik?action=train&number=${encodeURIComponent(number)}`
      )
        .then(async (res) => ({ ok: res.ok, data: await res.json() }))
        .then(({ ok, data }) => {
          if (!active) return;
          if (ok) setJourney(data);
          else
            setError(
              t(
                data.error || 'Kunde inte hämta tåget.',
                /^Hittade inget tåg/.test(data.error || '') ? `No train ${number} found today.` : 'Could not load the train.'
              )
            );
        })
        .catch(
          () =>
            active &&
            setError(t('Kunde inte hämta tåget. Kontrollera uppkopplingen.', 'Could not load the train. Check your connection.'))
        );
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [number, trip?.id, trip?.date]);


  // Filtret på mål: slutstationen, eller en hållplats längre fram när linjernas hållplatser hämtats.
  const destTrimmed = destQuery.trim();
  const shownConnections = !connections
    ? []
    : connections
        // Turen man sitter på är ingen anslutning.
        .filter((c) => !trip || c.tripId !== trip.id)
        .map((c) => ({ c, m: matchConnection(c, destTrimmed) }))
        .filter(({ m }) => m.hit);

  // Anslutningarna visas direkt under stationen man tryckte på.
  const connectionList = !connections ? null : (

            <div style={{ margin: '4px 0 8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px', marginBottom: '6px' }}>
                <span style={{ minWidth: 0 }}>
                  <h3 style={{ fontSize: 'var(--fs-3)', fontWeight: 700, margin: 0 }}>
                    {t('Byte i', 'Change at')} {byteStation}
                  </h3>
                  <span style={{ fontSize: 'var(--fs-2)', color: colors.textDim }}>
                    {t(
                      `ankomst ${byteArrival.slice(11)} · bytestid ${transfer} min`,
                      `arrival ${byteArrival.slice(11)} · transfer time ${transfer} min`
                    )}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setByteStation(null)}
                  style={{
                    flexShrink: 0,
                    minHeight: '44px',
                    padding: '0 12px',
                    borderRadius: 'var(--radius-control)',
                    border: `1px solid ${colors.borderStrong}`,
                    backgroundColor: colors.surface,
                    color: colors.text,
                    fontSize: 'var(--fs-2)',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {t('Stäng', 'Close')}
                </button>
              </div>
              {connError ? <p style={{ color: colors.errorText, fontSize: 'var(--fs-2)' }}>{connError}</p> : null}
              {connections.length > 0 ? (
                <div style={{ margin: '2px 0 8px' }}>
                  <label htmlFor="byte-dest" className="sr-only">
                    {t('Vart ska du?', 'Where are you going?')}
                  </label>
                  <input
                    spellCheck={false}
                    id="byte-dest"
                    type="search"
                    value={destQuery}
                    onChange={(e) => {
                      setDestQuery(e.target.value);
                      setConnLimit(6);
                    }}
                    placeholder={t('Vart ska du? T.ex. Fruängen', 'Where to? E.g. Fruängen')}
                    autoComplete="off"
                    enterKeyHint="search"
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      padding: '0 12px',
                      borderRadius: 'var(--radius-control)',
                      border: `1px solid ${colors.borderStrong}`,
                      backgroundColor: colors.surface,
                      color: colors.text,
                      fontSize: 'var(--fs-3)',
                      boxSizing: 'border-box',
                    }}
                  />
                  {destTrimmed && !stopsReady ? (
                    <span role="status" style={{ display: 'block', marginTop: '4px', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                      {t('Letar även bland hållplatserna längs linjerna…', 'Also checking the stops along each line…')}
                    </span>
                  ) : null}
                </div>
              ) : null}
              {connections.length === 0 && !connError ? (
                <p style={{ color: colors.textDim, fontSize: 'var(--fs-2)' }}>
                  {t('Inga avgångar timmen efter ankomsten.', 'No departures in the hour after arrival.')}
                </p>
              ) : null}
              {connections.length > 0 && shownConnections.length === 0 && destTrimmed ? (
                <p style={{ color: colors.textDim, fontSize: 'var(--fs-2)' }}>
                  {stopsReady
                    ? t(
                        `Ingen anslutning mot ${destTrimmed} timmen efter ankomsten.`,
                        `No connection towards ${destTrimmed} in the hour after arrival.`
                      )
                    : t('Inget mål som matchar än, letar längs linjerna…', 'No match yet, checking along the lines…')}
                </p>
              ) : null}
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {shownConnections.slice(0, connLimit).map(({ c, m }) => {
                  const v = verdict(c, transfer, lang);
                  const chosen = saved && saved.line === c.line && saved.scheduledTime === c.scheduledTime;
                  const color = v.tone === 'miss' ? colors.textDim : v.tone === 'tight' ? colors.amber : colors.text;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        aria-pressed={Boolean(chosen)}
                        onClick={() => {
                          const b = { train: byteKey, station: byteStation, line: c.line, destination: c.destination, scheduledTime: c.scheduledTime };
                          setSaved(b);
                          storeByte(b);
                          // Valt: listan fälls ihop, bytet står överst (eller på kortet under Min resa).
                          setByteStation(null);
                          sheetRef.current?.scrollTo({ top: 0 });
                          onByteSaved?.();
                        }}
                        style={{
                          width: '100%',
                          minHeight: '52px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '6px 12px',
                          borderRadius: 'var(--radius-control)',
                          border: `1px solid ${chosen ? colors.accentStrong : colors.border}`,
                          backgroundColor: chosen ? colors.surfaceRaised : colors.surface,
                          color: colors.text,
                          textAlign: 'left',
                          cursor: 'pointer',
                          opacity: v.tone === 'miss' ? 0.6 : 1,
                        }}
                      >
                        <span style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 'var(--fs-3)', width: '44px', flexShrink: 0 }}>
                          {c.newTime || c.scheduledTime}
                        </span>
                        <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-2)', lineHeight: 1.3 }}>
                          <strong style={{ display: 'block' }}>{c.line}</strong>
                          <span style={{ color: colors.textDim }}>
                            {t('mot', 'to')} {c.destination}
                            {m.via ? ` · ${t('stannar i', 'stops at')} ${m.via}` : ''}
                            {c.track ? ` · ${trackLabel(c.track, lang)}` : ''}
                          </span>
                        </span>
                        <span style={{ flexShrink: 0, fontSize: 'var(--fs-2)', fontWeight: 700, color }}>{v.text}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {shownConnections.length > connLimit ? (
                <button
                  type="button"
                  onClick={() => setConnLimit((n) => n + 10)}
                  style={{ ...stopAction(false), marginTop: '6px', width: '100%' }}
                >
                  {t(`Visa fler (${shownConnections.length - connLimit} till)`, `Show more (${shownConnections.length - connLimit} more)`)}
                </button>
              ) : null}
            </div>
          
  );

  // Dela ankomst till en station: text med Hämta-länken, så att den som hämtar ser tåget live.
  const [sharedAt, setSharedAt] = useState('');
  async function shareArrivalAt(st: Stop) {
    if (!journey || !st.arrival) return;
    track('funktion', 0, 'dela_ankomst_tagresa');
    const text = buildArrivalMessage(
      {
        train: `${journey.product} ${journey.number}`,
        stop: st.name,
        scheduled: st.arrival.scheduled,
        expected: st.arrival.estimated,
        delay: st.arrival.delay,
        link: pickupLink({ number: journey.number, date: journey.date || '', signature: st.signature || '', stop: st.name }),
      },
      lang
    );
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setSharedAt(st.name);
      setTimeout(() => setSharedAt(''), 3000);
    } catch {
      // Varken delning eller urklipp: inget att göra.
    }
  }
  // Alla stopp som är kvar är inställda: tåget går inte, och ska inte sparas som mitt tåg.
  const stopsLeft = journey ? journey.stops.filter((st) => !st.passed) : [];
  const allCancelled = stopsLeft.length > 0 && stopsLeft.every((st) => st.cancelled);
  const title = journey
    ? `${trip ? lineLabel(journey.product, lang) : journey.product} ${journey.number}`.trim()
    : trip
    ? t('Hämtar resan…', 'Loading the journey…')
    : `${t('Tåg', 'Train')} ${number}`;

  return (
    <section
      ref={sheetRef}
      className="onboard-sheet"
      role="dialog"
      aria-modal="false"
      aria-labelledby="tagresa-rubrik"
      tabIndex={-1}
      style={{
        padding: '18px',
        borderRadius: 0,
        outline: 'none',
        backgroundColor: colors.surface,
        border: `1px solid ${colors.border}`,
        boxShadow: `0 -8px 28px ${colors.shadow}`,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
        <div style={{ minWidth: 0 }}>
          <span style={{ fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.textDim }}>
            {journey?.from && journey?.to ? `${journey.from} – ${journey.to}` : t('Tågets resa', "The train's journey")}
          </span>
          <h2 id="tagresa-rubrik" style={{ fontFamily: fonts.display, fontSize: 'var(--fs-5)', fontWeight: 800, margin: '2px 0 0' }}>
            {title}
          </h2>
          {journey?.operator ? <span style={{ fontSize: 'var(--fs-2)', color: colors.textDim }}>{journey.operator}</span> : null}
          {onToggleSaved && journey && (trainSaved || !allCancelled) ? (
            <button
              type="button"
              aria-pressed={trainSaved}
              onClick={onToggleSaved}
              style={{ ...stopAction(trainSaved), display: 'block', marginTop: '8px' }}
            >
              <span aria-hidden="true" style={{ display: 'inline-flex', color: trainSaved ? colors.onAccent : colors.brand, marginRight: '6px' }}>
                <StarIcon filled={trainSaved} size={16} />
              </span>
              {trainSaved ? t('Sparat som mitt tåg', 'Saved as my train') : t('Spara som mitt tåg', 'Save as my train')}
            </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            flexShrink: 0,
            minHeight: '44px',
            padding: '0 12px',
            borderRadius: 'var(--radius-control)',
            border: `1px solid ${colors.borderStrong}`,
            backgroundColor: colors.surface,
            color: colors.text,
            fontSize: 'var(--fs-2)',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {t('Stäng', 'Close')}
        </button>
      </div>

      {error ? (
        <p role="alert" style={{ margin: '14px 0 0', color: colors.errorText }}>
          {error}
        </p>
      ) : !journey ? (
        <p style={{ margin: '14px 0 0', color: colors.textDim }}>{t('Hämtar tåget…', 'Loading the train…')}</p>
      ) : (
        <>
          {allCancelled ? (
            <p role="alert" style={{ margin: '12px 0', fontWeight: 700, fontSize: 'var(--fs-3)', color: colors.cancelledText }}>
              {t('Inställt hela vägen.', 'Cancelled all the way.')}{' '}
              <span style={{ fontWeight: 400, color: colors.text }}>
                {t('Kolla med tågbolaget vilken avgång du får ta i stället.', 'Check with the train company which departure to take instead.')}
              </span>
            </p>
          ) : journey.position ? (
            <p
              aria-live="polite"
              style={{
                margin: '12px 0',
                padding: '10px 12px',
                borderRadius: 'var(--radius-control)',
                backgroundColor: colors.surfaceRaised,
                fontWeight: 700,
                fontSize: 'var(--fs-3)',
              }}
            >
              <span className="rt-dot" aria-hidden="true" style={{ display: 'inline-block', marginRight: '8px', verticalAlign: '1px' }} />
              {trainPosition(journey.position, lang)}
              {journey.standing ? (
                <span style={{ display: 'block', marginTop: '2px', fontSize: 'var(--fs-2)', color: colors.amber }}>
                  {t('Står still ute på linjen just nu', 'Standing still on the line right now')}
                </span>
              ) : null}
              {journey.occupancy ? (
                <span style={{ display: 'block', marginTop: '2px', fontWeight: journey.occupancy === 'full' ? 700 : 400, fontSize: 'var(--fs-2)', color: colors.textDim }}>
                  {occupancyText(journey.occupancy, lang)}
                </span>
              ) : null}
          {journey.gps && !journey.stops.every((st) => st.passed) ? <VehicleMap stops={journey.stops} gps={journey.gps} /> : null}
            </p>
          ) : null}
          {saved ? (
            <div
              aria-live="polite"
              style={{
                margin: '0 0 12px',
                padding: '12px 14px',
                borderRadius: 'var(--radius-control)',
                border: `1px solid ${colors.borderStrong}`,
              }}
            >
              <div style={{ fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.textDim }}>
                {t('Ditt byte i', 'Your change at')} {saved.station}
              </div>
              <div style={{ fontSize: 'var(--fs-3)', fontWeight: 700, marginTop: '2px' }}>
                {saved.line} {t('mot', 'to')} {saved.destination} {saved.scheduledTime}
              </div>
              <div style={{ fontSize: 'var(--fs-2)', marginTop: '2px' }}>
                {!connections ? (
                  <span style={{ color: colors.textDim }}>{t('Räknar…', 'Calculating…')}</span>
                ) : savedConn ? (
                  (() => {
                    const v = verdict(savedConn, transfer, lang);
                    const color = v.tone === 'miss' ? colors.cancelledText : v.tone === 'tight' ? colors.amber : colors.okText;
                    return (
                      <span style={{ color, fontWeight: 700 }}>
                        {v.text}
                        {savedConn.track ? <span style={{ color: colors.textDim, fontWeight: 400 }}> · {trackLabel(savedConn.track, lang)}</span> : null}
                        {v.tone === 'miss' ? <span style={{ color: colors.textDim, fontWeight: 400 }}> · {t('se nästa nedan', 'see the next one below')}</span> : null}
                      </span>
                    );
                  })()
                ) : (
                  <span style={{ color: colors.textDim }}>
                    {t('Bytet finns inte längre på tavlan.', 'The connection is no longer on the board.')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSaved(null);
                  storeByte(null);
                }}
                style={{ marginTop: '6px', minHeight: '44px', padding: 0, border: 'none', background: 'none', color: colors.textDim, fontSize: 'var(--fs-2)', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
              >
                {t('Ta bort bytet', 'Remove the connection')}
              </button>
            </div>
          ) : null}

          {pickByte ? (
            <p
              style={{
                margin: '0 0 8px',
                padding: '10px 12px',
                borderRadius: 'var(--radius-control)',
                backgroundColor: colors.accentTint,
                fontSize: 'var(--fs-3)',
                fontWeight: 700,
              }}
            >
              {t('Tryck på stationen där du byter, och välj Byte här.', 'Tap the station where you change, then choose Change here.')}
            </p>
          ) : null}

          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {journey.stops.map((st, i) => (
              <React.Fragment key={`${st.signature}-${i}`}>
              <li
                style={{
                  display: 'grid',
                  gridTemplateColumns: '14px minmax(0, 1fr) auto',
                  gap: '10px',
                  alignItems: 'start',
                  padding: '8px 0',
                  borderTop: i === 0 ? 'none' : `1px solid ${colors.border}`,
                }}
                // Passerat: sten i stället för genomskinlighet, så att texten håller 4,5:1.
                className={st.passed ? 'row-unreachable' : undefined}
              >
                <span
                  aria-hidden="true"
                  style={{
                    marginTop: '5px',
                    width: '10px',
                    height: '10px',
                    borderRadius: '50%',
                    border: `2px solid ${colors.text}`,
                    backgroundColor: st.passed ? colors.text : 'transparent',
                    boxSizing: 'border-box',
                  }}
                />
                <span style={{ minWidth: 0 }}>
                  <button
                    type="button"
                    aria-expanded={openStop === `${st.name}-${i}`}
                    onClick={() => setOpenStop(openStop === `${st.name}-${i}` ? null : `${st.name}-${i}`)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      minHeight: '44px',
                      padding: 0,
                      border: 'none',
                      background: 'none',
                      color: colors.text,
                      fontWeight: 700,
                      fontSize: 'var(--fs-3)',
                      textAlign: 'left',
                      cursor: 'pointer',
                      textDecoration: st.cancelled ? 'line-through' : 'none',
                    }}
                  >
                    {st.name}
                    <span aria-hidden="true" style={{ color: colors.textDim, fontWeight: 400 }}>
                      {openStop === `${st.name}-${i}` ? '▴' : '▾'}
                    </span>
                  </button>
                  <span style={{ display: 'block', fontSize: 'var(--fs-2)', color: st.cancelled ? colors.cancelledText : colors.textDim }}>
                    {[
                      st.cancelled ? t('Inställd här', 'Cancelled here') : '',
                      offStation === st.name ? t('Du kliver av här', 'You get off here') : '',
                      st.trackText ? trackLabel(st.trackText, lang) : st.track ? `${t('Spår', 'Track')} ${st.track}` : '',
                      ...(st.deviation || []),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span style={{ textAlign: 'right', fontSize: 'var(--fs-2)', fontVariantNumeric: 'tabular-nums' }}>
                  {timeCell(st.arrival, t('Ankomst', 'Arrival'))}
                  {timeCell(st.departure, t('Avgång', 'Departure'))}
                </span>
                {openStop === `${st.name}-${i}` ? (
                  <span style={{ gridColumn: '2 / -1', display: 'flex', flexWrap: 'wrap', gap: '8px', paddingBottom: '4px' }}>
                    {!st.passed && st.arrival && !st.cancelled ? (
                      <button
                        type="button"
                        aria-pressed={byteStation === st.name}
                        onClick={() => {
                          setByteStation(byteStation === st.name ? null : st.name);
                          setOpenStop(null);
                        }}
                        style={stopAction(byteStation === st.name)}
                      >
                        {byteStation === st.name ? `${t('Byte här', 'Change here')} ✓` : t('Byte här', 'Change here')}
                      </button>
                    ) : null}
                    {onSetOff && i > 0 && !st.cancelled ? (
                      <button
                        type="button"
                        aria-pressed={offStation === st.name}
                        onClick={() => {
                          onSetOff(offStation === st.name ? null : st.name);
                          setOpenStop(null);
                        }}
                        style={stopAction(offStation === st.name)}
                      >
                        {offStation === st.name ? `${t('Jag kliver av här', 'I get off here')} ✓` : t('Jag kliver av här', 'I get off here')}
                      </button>
                    ) : null}
                    {i > 0 && !st.passed && !st.cancelled && st.arrival && st.signature && !st.areaId && journey.number ? (
                      // Hämta-länken direkt från tågets resa, utan att först spara tåget (granskningen varv två, punkt 8).
                      <button type="button" onClick={() => shareArrivalAt(st)} style={stopAction(false)}>
                        {sharedAt === st.name ? t('Kopierat, klistra in i ett meddelande', 'Copied, paste it into a message') : t('Dela ankomst hit', 'Share arrival here')}
                      </button>
                    ) : null}
                    {onOpenStation ? (
                      <button type="button" onClick={() => onOpenStation(st.name, st.areaId)} style={stopAction(false)}>
                        {t('Visa tavlan för', 'Show the board for')} {st.name}
                      </button>
                    ) : null}
                  </span>
                ) : null}
                {byteStation === st.name && journey.stops.findIndex((x) => x.name === st.name) === i ? (
                  <div style={{ gridColumn: '1 / -1' }}>
                    {connections ? connectionList : <p style={{ margin: '4px 0 8px', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                        {t('Hämtar anslutningar…', 'Loading connections…')}
                      </p>}
                  </div>
                ) : null}
              </li>
              {journey.gps && journey.gps.after === i && journey.stops[i + 1] ? (
                // Här är fordonet just nu, enligt dess GPS.
                <li
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    margin: '0 -6px',
                    padding: '8px 6px',
                    borderRadius: 'var(--radius-control)',
                    backgroundColor: colors.surfaceRaised,
                    fontSize: 'var(--fs-2)',
                    fontWeight: 700,
                  }}
                >
                  <span className="rt-dot" aria-hidden="true" style={{ flexShrink: 0, marginLeft: '2px' }} />
                  <span>
                    {t('Här nu', 'Here now')}
                    <span style={{ fontWeight: 400, color: colors.textDim }}>
                      {' · '}
                      {journey.gps.metersToNext < 60
                        ? t(`vid ${journey.stops[i + 1].name}`, `at ${journey.stops[i + 1].name}`)
                        : t(
                            `${meters(journey.gps.metersToNext, 'sv')} till ${journey.stops[i + 1].name}`,
                            `${meters(journey.gps.metersToNext, 'en')} to ${journey.stops[i + 1].name}`
                          )}
                      {gpsClock(journey.gps.at) ? ` · GPS ${gpsClock(journey.gps.at)}` : ''}
                    </span>
                  </span>
                </li>
              ) : null}
              </React.Fragment>
            ))}
          </ol>
          <p style={{ fontSize: 'var(--fs-2)', color: colors.textDim, margin: '12px 0 0' }}>
            {trip
              ? journey.gps
                ? t(
                    'Från Trafiklab. Läget kommer från fordonets GPS och uppdateras ungefär en gång i minuten.',
                    "From Trafiklab. The position comes from the vehicle's GPS and updates about once a minute."
                  )
                : t(
                    'Från Trafiklab. Läget är beräknat från tiderna vid hållplatserna, inte från GPS.',
                    'From Trafiklab. The position is calculated from the times at each stop, not from GPS.'
                  )
              : t(
                  'Tåginformation från Trafikverket. Överst ankomst, under avgång.',
                  'Train information from Trafikverket. Arrival on top, departure below.'
                )}
          </p>
          {/* Sidan finns bara på svenska (lib/trainPage.mjs). */}
          {!trip && lang === 'sv' && hasOwnPage(journey.product) ? (
            <a
              href={`/tag/${journey.number}`}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', color: colors.text, fontSize: 'var(--fs-2)', fontWeight: 700 }}
            >
              Så sent brukar {journey.product} {journey.number} vara
            </a>
          ) : null}
        </>
      )}
    </section>
  );
}
