'use client';
import React, { useEffect, useRef, useState } from 'react';
import { colors, fonts, labelStyle } from './styles';
import { useLang } from '../lib/i18n';
import { flightStatus, trainPosition } from '../lib/lang';
import Header from './Header';
import ModeTabs, { type MenuKey } from './ModeTabs';
import { directionsLink } from '../lib/carInstead.mjs';
import { track } from '../lib/track';
import { parseStockholm } from '../lib/sweTime.mjs';
import type { Flight } from '../lib/types';
import { airportByIata } from '../lib/flights.mjs';
import { AIRPORT_PICKUP, exitMinutes, readFlightLink } from '../lib/pickupSpots.mjs';
import { eventText, type RoadEvent } from '../lib/roadEventText';
import { conditionText, type RoadCondition } from '../lib/roadConditionText';
import CarParkInfo, { type ChargerSpot, type ParkingSpot } from './CarParkInfo';
import { PICKUP_MARGIN, clock, earlierNotice, leaveByMs, leaveStage, steadyNext, type Steady } from '../lib/leaveBy.mjs';

type Part = { scheduled: string; estimated?: string; actual?: string; delay: number };
type Stop = { name: string; signature?: string; arrival?: Part; departure?: Part; track?: string; cancelled?: boolean; passed?: boolean; lat?: number; lon?: number };
type Journey = { number: string; date: string; product?: string; operator?: string; position?: string; stops: Stop[] };
type Point = { lat: number; lon: number };
type Place = { name: string; detail?: string; lat?: number; lon?: number };
type Drive = { minutes: number; km: number | null; delayMin: number | null; events: RoadEvent[]; roadCondition?: RoadCondition | null; parking?: ParkingSpot[]; chargers?: ChargerSpot[]; chargersFrom?: string; checkedAt: string | null };


const TRAIN_REFRESH_MS = 60_000;
const FLIGHT_REFRESH_MS = 120_000;
// Var tredje minut: vägen cachas tio minuter på servern, händelser och kö två minuter.
const DRIVE_REFRESH_MS = 3 * 60_000;

function readLink() {
  const p = new URLSearchParams(window.location.search);
  const number = (p.get('tag') || '').trim();
  const date = (p.get('datum') || '').trim();
  const signature = (p.get('till') || '').trim().slice(0, 12);
  const name = (p.get('n') || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 80);
  if (!/^\d{1,6}$/.test(number) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !signature) return null;
  return { number, date, signature, name };
}

/** Ankomsten i millisekunder. Efter midnatt (före tågets första avgång) räknas nästa dygn. */
function arrivalMs(j: Journey, stop: Stop): number | null {
  const a = stop.arrival || stop.departure;
  if (!a) return null;
  const time = a.actual || a.estimated || a.scheduled;
  let ms = parseStockholm(`${j.date}T${time}`);
  const first = j.stops[0]?.departure?.scheduled;
  const firstMs = first ? parseStockholm(`${j.date}T${first}`) : null;
  if (ms !== null && firstMs !== null && ms < firstMs - 60_000) ms += 86_400_000;
  return ms;
}

/**
 * Hämta (juryn 29 nov 2026, v1): sidan bakom länken i "Dela ankomst". Den som ska hämta
 * ser tåget live och, efter "Jag hämtar", när hen senast ska åka. Ingen app, inget konto.
 * Platsen frågas först efter trycket, avrundas på servern och sparas inte.
 */
export default function PickupPage() {
  const { lang, t } = useLang();
  const [link, setLink] = useState<ReturnType<typeof readLink>>(null);
  const [flightLink, setFlightLink] = useState<ReturnType<typeof readFlightLink>>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [bad, setBad] = useState(false);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [picking, setPicking] = useState(false);
  const [origin, setOrigin] = useState<Point | null>(null);
  const [originName, setOriginName] = useState('');
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState('');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Place[]>([]);
  const [drive, setDrive] = useState<Drive | null>(null);
  const [driveError, setDriveError] = useState('');
  const [steady, setSteady] = useState<Steady | null>(null);
  const [said, setSaid] = useState('');
  const firstAnswer = useRef(false);
  // Flyget har synts: tavlan tar bort det 15 min efter landning, men resenären är kvar inne längre.
  const seenFlight = useRef(false);

  useEffect(() => {
    const l = readLink();
    const fl = l ? null : readFlightLink(new URLSearchParams(window.location.search));
    if (l) setLink(l);
    else if (fl) setFlightLink(fl);
    else setBad(true);
    track('funktion', 0, 'hamta_oppnad');
  }, []);

  // Tåget, var 60:e sekund medan sidan syns.
  useEffect(() => {
    if (!link) return;
    let alive = true;
    async function load() {
      try {
        const res = await fetch(`/api/trafik?action=train&number=${link!.number}&date=${link!.date}`);
        const data = await res.json();
        if (!alive) return;
        if (!res.ok || !Array.isArray(data.stops)) {
          setError(data.error || 'notfound');
          return;
        }
        setJourney(data as Journey);
        setError('');
        setUpdated(Date.now());
      } catch {
        if (alive) setError('net');
      }
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, TRAIN_REFRESH_MS);
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      alive = false;
      clearInterval(timer);
      clearInterval(tick);
    };
  }, [link]);

  // Flyget, från flygplatsens ankomsttavla varannan minut (samma källa som fliken Flyg).
  useEffect(() => {
    if (!flightLink) return;
    let alive = true;
    async function load() {
      try {
        const res = await fetch(`/api/trafik?action=flights&airport=${flightLink!.airport}&direction=arrivals`);
        const data = await res.json();
        if (!alive) return;
        const f = Array.isArray(data.flights)
          ? (data.flights as Flight[]).find((x) => x.flightId.replace(/\s+/g, '') === flightLink!.flightId && x.scheduledAt.slice(0, 16) === flightLink!.scheduledAt)
          : null;
        if (!f) {
          // Senast kända läget gäller tills sidan säger att resan är slut (buggpanelen 28 dec 2026).
          if (seenFlight.current && res.ok) return;
          setError(res.ok ? 'notfound' : 'net');
          return;
        }
        seenFlight.current = true;
        setFlight(f);
        setError('');
        setUpdated(Date.now());
      } catch {
        if (alive) setError('net');
      }
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, FLIGHT_REFRESH_MS);
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      alive = false;
      clearInterval(timer);
      clearInterval(tick);
    };
  }, [flightLink]);
  const landsMs = flight ? parseStockholm(flight.expectedAt) : null;
  const exitMin = exitMinutes(flight);
  const airportName = flightLink ? airportByIata(flightLink.airport)?.short || flightLink.airport : '';

  const stop = journey && link ? journey.stops.find((s) => s.signature === link.signature) || journey.stops.find((s) => s.name === link.name) || null : null;
  const stationName = stop?.name || link?.name || airportName;
  // Hur många stopp tåget har kvar innan det är framme där du hämtar.
  const stopIdx = journey && stop ? journey.stops.indexOf(stop) : -1;
  const stopsLeft = stopIdx > 0 && journey && journey.stops.some((x) => x.passed) ? journey.stops.slice(0, stopIdx).filter((x) => !x.passed && !x.cancelled).length : 0;
  const part = stop?.arrival || stop?.departure;
  const shown = part ? part.actual || part.estimated || part.scheduled : '';
  const delay = part?.delay && part.delay > 0 ? Math.round(part.delay) : 0;
  const live = Boolean(part?.estimated || part?.actual);
  const arrived = Boolean(part?.actual) || Boolean(stop?.passed);
  const targetMs = flightLink ? (landsMs !== null ? landsMs + exitMin * 60_000 : null) : journey && stop ? arrivalMs(journey, stop) : null;
  const over = targetMs !== null && now - targetMs > 6 * 3600_000;
  const trainName = journey ? [journey.product, journey.number].filter(Boolean).join(' ') : link ? `${t('Tåg', 'Train')} ${link.number}` : '';

  // Körtid från platsen till stationen, om igen var tionde minut (servern cachar).
  const to = flightLink ? AIRPORT_PICKUP[flightLink.airport] || null : stop && Number.isFinite(stop.lat) && Number.isFinite(stop.lon) ? { lat: stop.lat as number, lon: stop.lon as number } : null;
  const toKey = to ? `${to.lat},${to.lon}` : '';
  useEffect(() => {
    if (!origin || !to) return;
    let alive = true;
    async function load() {
      try {
        const res = await fetch('/api/trafik?action=drive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: origin, to }),
        });
        const data = await res.json();
        if (!alive) return;
        if (!res.ok || !Number.isFinite(data.minutes)) {
          setDriveError(data.error || 'drive');
          return;
        }
        setDrive({
          minutes: data.minutes,
          km: Number.isFinite(data.km) ? data.km : null,
          delayMin: Number.isFinite(data.delayMin) ? data.delayMin : null,
          events: Array.isArray(data.events) ? data.events : [],
          roadCondition: data.roadCondition && Number.isFinite(data.roadCondition.code) ? data.roadCondition : null,
          parking: Array.isArray(data.parking) ? data.parking : [],
          chargers: Array.isArray(data.chargers) ? data.chargers : [],
          chargersFrom: typeof data.chargersFrom === 'string' ? data.chargersFrom : undefined,
          checkedAt: typeof data.checkedAt === 'string' ? data.checkedAt : null,
        });
        setDriveError('');
      } catch {
        if (alive) setDriveError('net');
      }
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, DRIVE_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin?.lat, origin?.lon, toKey]);

  // Klockslaget, med samma regel som Min resa och Flyg: tidigare direkt, senare först när det ligger fast.
  const marginMin = flightLink ? PICKUP_MARGIN.airport : PICKUP_MARGIN.station;
  const candidate = targetMs !== null && drive ? leaveByMs({ targetMs, travelMin: drive.minutes + (drive.delayMin || 0), marginMin }) : null;
  useEffect(() => {
    if (candidate === null) return;
    setSteady((s) => steadyNext(s, candidate, Date.now()));
  }, [candidate]);
  const leaveMs = steady ? steady.shownMs : null;
  const driveTotal = drive ? drive.minutes + (drive.delayMin || 0) : 0;
  const earlier = earlierNotice(steady, now);
  const stage = leaveStage(leaveMs, now);

  useEffect(() => {
    if (leaveMs === null) return;
    if (!firstAnswer.current) {
      firstAnswer.current = true;
      track('funktion', 0, 'hamta_svar');
      return;
    }
    // Skärmläsaren får höra en ny tid, bara när den faktiskt flyttats (minst 3 min, se leaveBy).
    setSaid(t(`Ny tid. Åk senast klockan ${clock(leaveMs).replace(':', '.')}.`, `New time. Leave by ${clock(leaveMs)}.`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaveMs]);

  // Adressförslag medan man skriver.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3 || origin) {
      setHits([]);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const near = to ? `&lat=${to.lat}&lon=${to.lon}` : '';
        const res = await fetch(`/api/trafik?action=places&q=${encodeURIComponent(q)}${near}`);
        const data = await res.json();
        if (alive) setHits(Array.isArray(data.places) ? (data.places as Place[]).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).slice(0, 4) : []);
      } catch {
        if (alive) setHits([]);
      }
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, origin, toKey]);

  function startPickup() {
    setPicking(true);
    track('funktion', 0, 'jag_hamtar');
  }

  // Fokus följer med: först till platsvalet, sedan till svaret (ChatGPT-panelerna, fynd 5).
  useEffect(() => {
    if (picking && !origin) document.getElementById('hamta-min-plats')?.focus();
  }, [picking, origin]);
  const hasLeave = leaveMs !== null && Boolean(drive);
  const leaveFocused = useRef(false);
  useEffect(() => {
    if (!hasLeave || !picking || leaveFocused.current) return;
    leaveFocused.current = true;
    document.getElementById('hamta-ak-senast')?.focus();
  }, [hasLeave, picking]);
  // Fliken heter som det man hämtar: flyg eller tåg. Sätts en stund efter start, annars skriver sidans egen titel över den.
  const pageTitle = flightLink ? t(`Hämta ${flightLink.flightId} vid ${airportName} | alltid i tid`, `Pick up ${flightLink.flightId} at ${airportName} | alltid i tid`) : '';
  useEffect(() => {
    if (!pageTitle) return;
    const timer = setTimeout(() => {
      document.title = pageTitle;
    }, 600);
    return () => clearTimeout(timer);
  }, [pageTitle]);

  function locateMe() {
    setLocError('');
    if (!navigator.geolocation) {
      setLocError(t('Platsen går inte att använda här. Skriv en adress i stället.', "Location isn't available here. Type an address instead."));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setOrigin({ lat: p.coords.latitude, lon: p.coords.longitude });
        setOriginName(t('din plats', 'your location'));
      },
      () => {
        setLocating(false);
        setLocError(t('Fick ingen plats. Skriv en adress i stället.', 'No location. Type an address instead.'));
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  }

  function changePlace() {
    setOrigin(null);
    setOriginName('');
    setDrive(null);
    setSteady(null);
    firstAnswer.current = false;
    setQuery('');
  }

  const big: React.CSSProperties = {
    margin: 0,
    fontFamily: fonts.display,
    fontWeight: 800,
    fontSize: 'var(--fs-6)',
    fontStretch: 'var(--stretch-head)',
    lineHeight: 1,
    letterSpacing: '-0.015em',
    fontVariantNumeric: 'proportional-nums',
  };
  // Samma etikett som Min resa-kortet ("TILL MALMÖ"): liten, bred, versaler.
  const label: React.CSSProperties = { ...labelStyle, margin: 0 };
  const primary: React.CSSProperties = {
    width: '100%',
    minHeight: '48px',
    border: 'none',
    borderRadius: 'var(--radius-control)',
    backgroundColor: colors.text,
    color: colors.bg,
    fontFamily: fonts.display,
    fontSize: 'var(--fs-3)',
    fontWeight: 800,
    cursor: 'pointer',
  };
  const rowButton: React.CSSProperties = {
    display: 'block',
    width: '100%',
    minHeight: '48px',
    padding: '10px 0',
    border: 'none',
    borderBottom: `1px solid ${colors.border}`,
    background: 'none',
    color: colors.text,
    textAlign: 'left',
    fontSize: 'var(--fs-3)',
    fontWeight: 700,
    cursor: 'pointer',
  };

  const homeLink = (
    <a href="/?utm_source=hamta" className="row-link" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', color: colors.text, fontWeight: 700 }}>
      {t('Själv på väg någonstans? Avgångar nära dig →', 'Travelling yourself? Departures near you →')}
    </a>
  );

  // Menyn som i appen (Nils 29 nov 2026): man ska aldrig sitta fast på Hämta.
  function goTab(key: MenuKey) {
    window.location.href = key === 'trafik' ? '/?utm_source=hamta' : `/?flik=${key}&utm_source=hamta`;
  }

  // Efter "Jag hämtar": vägbeskrivning och ett sms till den du hämtar.
  const meetWhere = flightLink ? `${airportName}${flight?.terminal ? ` terminal ${flight.terminal}` : ''}` : stationName;
  const arriveAt = leaveMs !== null && drive ? leaveMs + driveTotal * 60_000 : null;
  const smsText =
    arriveAt !== null
      ? flightLink
        ? t(
            `Jag hämtar dig på ${airportName}. Vi ses i ankomsthallen${flight?.terminal ? `, terminal ${flight.terminal}` : ''}, ca ${clock(Math.max(arriveAt, targetMs ?? arriveAt))}.`,
            `I'm picking you up at ${airportName}. See you in the arrivals hall${flight?.terminal ? `, terminal ${flight.terminal}` : ''}, around ${clock(Math.max(arriveAt, targetMs ?? arriveAt))}.`
          )
        : t(`Jag hämtar dig. Är vid ${meetWhere} ca ${clock(arriveAt)}.`, `I'm picking you up. At ${meetWhere} around ${clock(arriveAt)}.`)
      : '';
  const smallLink: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', minHeight: '44px', color: colors.text, fontWeight: 700 };
  const helpers =
    arriveAt !== null && origin && to ? (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 18px', marginTop: '6px' }}>
        <a href={directionsLink(origin, to)} target="_blank" rel="noopener noreferrer" className="row-link" style={smallLink}>
          {t('Vägbeskrivning', 'Directions')} →
        </a>
        <a href={`sms:?&body=${encodeURIComponent(smsText)}`} className="row-link" style={smallLink} onClick={() => track('funktion', 0, 'hamta_sms')}>
          {t('Sms: jag är på väg', 'Text: on my way')} →
        </a>
      </div>
    ) : null;

  const driveSection = (
      <>
        {leaveMs !== null && drive ? (
          <section id="hamta-ak-senast" tabIndex={-1} aria-label={t('När du ska åka', 'When to leave')} style={{ outline: 'none' }}>
            <p style={label}>{t('Åk senast', 'Leave by')}</p>
            <p
              style={{ ...big, color: stage === 'now' || stage === 'late' ? colors.amber : colors.text }}
            >
              {/* Uppläsningen står som text: aria-label på ett stycke läses inte på Android. */}
              <span className="sr-only">
                {t(
                `Åk senast klockan ${clock(leaveMs).replace(':', '.')}. ${flightLink ? `Resenären är ute ungefär ${clock(targetMs as number).replace(':', '.')}` : `Tåget kommer ${shown.replace(':', '.')}`}. Körtid cirka ${driveTotal} minuter, ${drive.delayMin === null ? 'utan trafik' : 'med trafiken nu'}.`,
                `Leave by ${clock(leaveMs)}. ${flightLink ? `Your traveller is out around ${clock(targetMs as number)}` : `The train arrives ${shown}`}. Driving time about ${driveTotal} minutes, ${drive.delayMin === null ? 'without traffic' : 'with traffic now'}.`
              )}
              </span>
              <span key={leaveMs} aria-hidden="true" className="tick-in" style={{ display: 'inline-block' }}>
                {clock(leaveMs)}
              </span>
            </p>
            <p style={{ margin: '8px 0 0', fontWeight: 700 }}>
              {stage === 'early'
                ? t('Du hinner. Åk, kör inte fort.', 'You have time. Drive calmly.')
                : stage === 'soon'
                ? t(`Åk om ${Math.max(1, Math.round((leaveMs - now) / 60_000))} min.`, `Leave in ${Math.max(1, Math.round((leaveMs - now) / 60_000))} min.`)
                : stage === 'now'
                ? t('Åk nu.', 'Leave now.')
                : flightLink
                ? t('Åk nu. Resenären får vänta några minuter.', 'Leave now. Your traveller will wait a few minutes.')
                : t('Åk nu. Du kommer några minuter efter tåget.', 'Leave now. You will be a few minutes after the train.')}
            </p>
            <p style={{ margin: '4px 0 0', color: colors.textDim }}>
              {drive.delayMin === null
                ? t(
                    `Körtid ca ${drive.minutes} min, utan trafik, plus ${marginMin} min att parkera.`,
                    `About ${drive.minutes} min by car, without traffic, plus ${marginMin} min to park.`
                  )
                : drive.delayMin > 0
                ? t(
                    `Körtid ca ${driveTotal} min med trafiken nu (+${drive.delayMin} min), plus ${marginMin} min att parkera.`,
                    `About ${driveTotal} min by car with traffic now (+${drive.delayMin} min), plus ${marginMin} min to park.`
                  )
                : t(
                    `Körtid ca ${drive.minutes} min, ingen kö just nu, plus ${marginMin} min att parkera.`,
                    `About ${drive.minutes} min by car, no queues right now, plus ${marginMin} min to park.`
                  )}
            </p>
            {arriveAt !== null ? (
              <p style={{ margin: '4px 0 0', color: colors.textDim }}>
                {t(
                  `Åker du då är du vid ${meetWhere} ca ${clock(arriveAt)}${drive.km ? `, ${String(drive.km).replace('.', ',')} km` : ''}.`,
                  `Leave then and you reach ${meetWhere} around ${clock(arriveAt)}${drive.km ? `, ${drive.km} km` : ''}.`
                )}
              </p>
            ) : null}
            {drive.events.length ? (
              <ul aria-label={t('På vägen', 'On the way')} style={{ listStyle: 'none', margin: '10px 0 0', padding: 0 }}>
                {drive.events.map((ev) => {
                  const serious = (ev.kind === 'accident' || ev.kind === 'obstacle') && ev.severity >= 4;
                  return (
                    <li key={ev.id} style={{ margin: '4px 0 0', fontWeight: serious ? 700 : 400, color: serious ? colors.amber : colors.text }}>
                      {serious ? <span aria-hidden="true">⚠ </span> : null}
                      {eventText(ev, lang)}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {drive.roadCondition ? (
              // Väglaget (Trafikverket RoadCondition): bara när det är besvärligt, i fet orange vid is och snö.
              <p style={{ margin: '6px 0 0', fontWeight: drive.roadCondition.code >= 3 ? 700 : 400, color: drive.roadCondition.code >= 3 ? colors.amber : colors.text }}>
                {conditionText(drive.roadCondition, lang)}
              </p>
            ) : null}
            {drive.checkedAt ? (
              <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                {drive.events.length
                  ? t(`Trafikverket, mest statliga vägar · ${drive.checkedAt}`, `Swedish Transport Administration, mostly state roads · ${drive.checkedAt}`)
                  : t(
                      `Inga olyckor eller hinder på vägen enligt Trafikverket (mest statliga vägar) · ${drive.checkedAt}`,
                      `No accidents or obstructions on the way, says the Swedish Transport Administration (mostly state roads) · ${drive.checkedAt}`
                    )}
              </p>
            ) : null}
            <CarParkInfo parking={drive.parking} chargers={drive.chargers} chargersFrom={drive.chargersFrom} />
            {earlier !== null ? (
              <p style={{ margin: '8px 0 0', color: colors.amber, fontWeight: 700 }}>
                {t(`Tidigare än nyss, var ${clock(earlier)}.`, `Earlier than before, was ${clock(earlier)}.`)}
              </p>
            ) : null}
            <p style={{ margin: '12px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
              {t('Från', 'From')} {originName}.{' '}
              <button type="button" onClick={changePlace} className="row-link" style={{ minHeight: '44px', border: 'none', background: 'none', padding: 0, color: colors.text, fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>
                {t('Ändra', 'Change')}
              </button>
            </p>
            {helpers}
          </section>
        ) : origin ? (
          driveError && to ? (
            <div>
              <p style={{ margin: 0 }}>
                {t('Körtiden saknas just nu. Vi försöker igen om tre minuter.', 'No driving time right now. We try again in three minutes.')}
              </p>
              <a href={directionsLink(origin, to)} target="_blank" rel="noopener noreferrer" className="row-link" style={smallLink}>
                {t('Öppna vägbeskrivningen så länge', 'Open directions meanwhile')} →
              </a>
            </div>
          ) : (
            <p style={{ color: colors.textDim }}>
              {driveError
                ? t('Körtid saknas för den här platsen. Hör av dig till den du hämtar.', 'No driving time for this place. Check with the person you are picking up.')
                : t('Räknar körtiden…', 'Working out the driving time…')}
            </p>
          )
        ) : !picking ? (
          <button type="button" onClick={startPickup} className="press" style={primary}>
            {t('Jag hämtar', "I'm picking up")}
          </button>
        ) : (
          <div>
            <button id="hamta-min-plats" type="button" onClick={locateMe} style={rowButton} disabled={locating}>
              {locating ? t('Hämtar platsen…', 'Finding you…') : t('Använd min plats', 'Use my location')}
            </button>
            <label htmlFor="hamta-adress" style={{ display: 'block', marginTop: '14px', fontSize: 'var(--fs-2)', fontWeight: 700 }}>
              {t('Eller skriv var du åker från', 'Or type where you leave from')}
            </label>
            <input
              spellCheck={false}
              id="hamta-adress"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="street-address"
              enterKeyHint="search"
              placeholder={t('Adress eller plats', 'Address or place')}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                minHeight: '48px',
                marginTop: '6px',
                padding: '0 12px',
                borderRadius: 'var(--radius-control)',
                border: `1px solid ${colors.borderStrong}`,
                backgroundColor: colors.surface,
                color: colors.text,
                fontSize: '16px',
              }}
            />
            {hits.length ? (
              <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
                {hits.map((h, i) => (
                  <li key={`${h.name}-${i}`}>
                    <button
                      type="button"
                      style={{ ...rowButton, fontWeight: 400 }}
                      onClick={() => {
                        setOrigin({ lat: h.lat as number, lon: h.lon as number });
                        setOriginName(h.name);
                        setHits([]);
                      }}
                    >
                      <strong>{h.name}</strong>
                      {h.detail ? <span style={{ color: colors.textDim }}> · {h.detail}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {locError ? <p style={{ color: colors.amber, fontWeight: 700 }}>{locError}</p> : null}
            <p style={{ margin: '10px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
              {t('Platsen används bara för körtiden och sparas inte.', 'Your location is only used for the driving time and is not stored.')}
            </p>
          </div>
        )}
      </>
  );

  let body: React.ReactNode;
  if (bad) {
    body = <p>{t('Länken är inte hel. Be den som skickade den att dela igen.', 'The link is incomplete. Ask the sender to share it again.')}</p>;
  } else if (flightLink) {
    const name = flight ? `${flight.flightId}${flight.place ? ` ${t('från', 'from')} ${flight.place}` : ''}` : flightLink.flightId;
    const lands = landsMs !== null ? clock(landsMs) : '';
    if (!flight && error) {
      body = (
        <p>
          {error === 'net'
            ? t('Kunde inte hämta flyget just nu. Sidan försöker igen.', 'Could not fetch the flight right now. Trying again.')
            : (parseStockholm(flightLink.scheduledAt) ?? Infinity) < Date.now() - 30 * 60_000
            ? t(
                `${flightLink.flightId} har redan landat och syns inte längre på ankomsttavlan för ${airportName}.`,
                `${flightLink.flightId} has already landed and is no longer on the ${airportName} arrivals board.`
              )
            : t(
                `Hittade inte ${flightLink.flightId} på ankomsttavlan för ${airportName}. Flyget syns där ungefär ett dygn före landning.`,
                `Couldn't find ${flightLink.flightId} on the ${airportName} arrivals board. Flights show there about a day before landing.`
              )}
        </p>
      );
    } else if (!flight) {
      body = <p style={{ color: colors.textDim }}>{t('Hämtar flyget…', 'Loading the flight…')}</p>;
    } else if (over) {
      body = (
        <>
          <p>{t('Den här resan är slut.', 'This trip has ended.')}</p>
          {homeLink}
        </>
      );
    } else if (flight.status === 'cancelled') {
      body = (
        <p style={{ color: colors.amber, fontWeight: 700 }}>
          {t(`${flight.flightId} till ${airportName} är inställt. Hör av dig till den du skulle hämta.`, `${flight.flightId} to ${airportName} is cancelled. Check with the person you are picking up.`)}
        </p>
      );
    } else if (flight.diverted && !flight.done) {
      // Omdirigerat: planet landar någon annanstans. Ingen "Åk senast" mot fel flygplats.
      body = (
        <p style={{ color: colors.amber, fontWeight: 700 }}>
          {t(
            `${flight.flightId} leds om och landar inte på ${airportName} som planerat. Åk inte än: hör av dig till den du ska hämta.`,
            `${flight.flightId} is diverted and will not land at ${airportName} as planned. Don't leave yet: check with the person you are picking up.`
          )}
        </p>
      );
    } else if (flight.done && targetMs !== null && now > targetMs + 30 * 60_000) {
      body = (
        <>
          <p style={big}>{t('Landat', 'Landed')} {lands}</p>
          <p style={{ margin: '8px 0 20px' }}>{flight.terminal ? `Terminal ${flight.terminal}.` : ''}</p>
          {homeLink}
        </>
      );
    } else {
      const late = flight.status === 'delayed' && flight.delayMinutes ? flight.delayMinutes : 0;
      body = (
        <>
          <p style={label}>
            {name} {t('till', 'to')} {airportName}
          </p>
          {/* När starten är vald är "Åk senast" svaret: det står före landningstiden. */}
          {hasLeave ? (
            <>
              {driveSection}
              <div style={{ height: '1px', backgroundColor: colors.text, margin: '18px 0' }} aria-hidden="true" />
              <p style={label}>{t('Landar', 'Lands')}</p>
            </>
          ) : null}
          <p
            style={big}
          >
            {/* Uppläsningen står som text: aria-label på ett stycke läses inte på Android. */}
            <span className="sr-only">
              {t(
              `${flight.flightId} landar på ${airportName} klockan ${lands.replace(':', '.')}${late ? `, ${late} minuter sent` : ''}.`,
              `${flight.flightId} lands at ${airportName} at ${lands}${late ? `, ${late} minutes late` : ''}.`
            )}
            </span>
            <span key={lands} aria-hidden="true" className="tick-in" style={{ display: 'inline-block' }}>
              {lands}
            </span>
          </p>
          <p style={{ margin: '8px 0 0' }}>
            {flight.done
              ? t(`Har landat ${lands}.`, `Landed ${lands}.`)
              : late
              ? t(`Beräknas ${lands} (+${late}).`, `Expected ${lands} (+${late}).`)
              : t('I tid.', 'On time.')}
            {flight.terminal ? ` Terminal ${flight.terminal}.` : ''}
          </p>
          <p style={{ margin: '2px 0 0', color: colors.textDim }}>
            {t(
              `Ute ca ${targetMs !== null ? clock(targetMs) : ''}: ${flight.domestic ? 'inrikes' : 'utrikes'} brukar ta ca ${exitMin} min från landning.`,
              `Out around ${targetMs !== null ? clock(targetMs) : ''}: ${flight.domestic ? 'domestic' : 'international'} usually takes about ${exitMin} min from landing.`
            )}
          </p>
          <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: '16px', rowGap: '4px', margin: '12px 0 0', fontSize: 'var(--fs-2)' }}>
            {[
              [t('Möt', 'Meet'), t(`Ankomsthallen${flight.terminal ? `, terminal ${flight.terminal}` : ''}`, `Arrivals hall${flight.terminal ? `, terminal ${flight.terminal}` : ''}`)],
              [t('Planerat', 'Scheduled'), flight.scheduledTime],
              ...(flightStatus(flight.statusText, lang) ? [[t('Status', 'Status'), flightStatus(flight.statusText, lang)]] : []),
              ...(flight.codeshare?.length ? [[t('Även som', 'Also as'), flight.codeshare.join(', ')]] : []),
            ].map(([k, v]) => (
              <React.Fragment key={k}>
                <dt style={{ color: colors.textDim }}>{k}</dt>
                <dd style={{ margin: 0, fontWeight: 700 }}>{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          {hasLeave ? null : (
            <>
              <div style={{ height: '1px', backgroundColor: colors.text, margin: '18px 0' }} aria-hidden="true" />
              {driveSection}
            </>
          )}
          <p style={{ margin: '24px 0 0', fontSize: 'var(--fs-1)', color: colors.textDim }}>
            {updated ? t(`Uppdaterat ${clock(updated)} · varannan minut, från ${airportName}s tavla${drive ? ' · körtid © OpenStreetMap' : ''}`, `Updated ${clock(updated)} · every 2 minutes, from the ${airportName} board${drive ? ' · driving time © OpenStreetMap' : ''}`) : ''}
          </p>
        </>
      );
    }
  } else if (!journey && error) {
    body = (
      <p>
        {error === 'net'
          ? t('Kunde inte hämta tåget just nu. Sidan försöker igen.', 'Could not fetch the train right now. Trying again.')
          : t(`Hittade inget tåg ${link?.number} den dagen.`, `Found no train ${link?.number} that day.`)}
      </p>
    );
  } else if (!journey || !link) {
    body = <p style={{ color: colors.textDim }}>{link ? t('Hämtar tåget…', 'Loading the train…') : t('Hämtar…', 'Loading…')}</p>;
  } else if (over) {
    body = (
      <>
        <p>{t('Den här resan är slut.', 'This trip has ended.')}</p>
        {homeLink}
      </>
    );
  } else if (!stop) {
    body = <p>{t(`Tåget stannar inte i ${link.name} i dag.`, `The train doesn't stop at ${link.name} today.`)}</p>;
  } else if (stop.cancelled) {
    body = (
      <p style={{ color: colors.amber, fontWeight: 700 }}>
        {t(`${trainName} är inställt till ${stationName}. Hör av dig till den du skulle hämta.`, `${trainName} is cancelled to ${stationName}. Check with the person you are picking up.`)}
      </p>
    );
  } else if (arrived) {
    body = (
      <>
        <p style={big}>{t('Framme', 'Arrived')} {shown}</p>
        <p style={{ margin: '8px 0 20px' }}>{stop.track ? `${t('Spår', 'Track')} ${stop.track}.` : ''}</p>
        {homeLink}
      </>
    );
  } else {
    const status = live
      ? delay
        ? t(`Beräknas ${shown} (+${delay}).`, `Expected ${shown} (+${delay}).`)
        : t('I tid.', 'On time.')
      : t('Tidtabell. Realtiden kommer när tåget har gått.', 'Timetable. Live times start once the train is running.');
    body = (
      <>
        <p style={label}>
          {trainName} {t('till', 'to')} {stationName}
        </p>
        <p
          style={big}
        >
          {/* Uppläsningen står som text: aria-label på ett stycke läses inte på Android. */}
          <span className="sr-only">
            {t(
            `${trainName} kommer till ${stationName} klockan ${shown.replace(':', '.')}${delay ? `, ${delay} minuter sent` : ''}.`,
            `${trainName} arrives at ${stationName} at ${shown}${delay ? `, ${delay} minutes late` : ''}.`
          )}
          </span>
          <span key={shown} aria-hidden="true" className="tick-in" style={{ display: 'inline-block' }}>
            {shown}
          </span>
        </p>
        <p style={{ margin: '8px 0 0' }}>
          {status}
          {stop.track ? ` ${t('Spår', 'Track')} ${stop.track}.` : ''}
        </p>
        {journey.position ? <p style={{ margin: '2px 0 0', color: colors.textDim }}>{trainPosition(journey.position, lang)}</p> : null}
        {stopsLeft > 0 ? (
          <p style={{ margin: '2px 0 0', color: colors.textDim }}>
            {stopsLeft === 1 ? t(`Ett stopp kvar före ${stationName}.`, `One stop left before ${stationName}.`) : t(`${stopsLeft} stopp kvar före ${stationName}.`, `${stopsLeft} stops left before ${stationName}.`)}
          </p>
        ) : null}
        <div style={{ height: '1px', backgroundColor: colors.text, margin: '18px 0' }} aria-hidden="true" />

        {driveSection}
        <p style={{ margin: '24px 0 0', fontSize: 'var(--fs-1)', color: colors.textDim }}>
          {updated
            ? t(`Uppdaterat ${clock(updated)} · varje minut${drive ? ' · körtid © OpenStreetMap' : ''}`, `Updated ${clock(updated)} · every minute${drive ? ' · driving time © OpenStreetMap' : ''}`)
            : ''}
        </p>
      </>
    );
  }

  return (
    <div className="app-shell" style={{ maxWidth: '860px', margin: '0 auto' }}>
      <a href="#innehall" className="skip-link">
        {t('Hoppa till innehållet', 'Skip to content')}
      </a>
      <Header linkBase="/" />
    <main id="innehall" tabIndex={-1} style={{ maxWidth: 'var(--read-width)', margin: '0 auto', paddingBottom: '96px', outline: 'none' }}>
      <ModeTabs active={null} onChange={goTab} hasJourney={false} />
      <h1 className="sr-only">{t(`Hämta vid ${stationName}`, `Pick up at ${stationName}`)}</h1>
      <div className="invert hero-card" style={{ padding: '14px 18px 16px', fontVariantNumeric: 'proportional-nums' }}>
        {body}
      </div>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      {/* Den som fått länken vet inte vad det här är: ordmärkets slogan och en rad om tjänsten (punkt 22). */}
      <p style={{ margin: '18px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
        <strong style={{ color: colors.text }}>alltid i tid.</strong> {t('För oss som inte kommer sent.', 'For those of us who are never late.')}{' '}
        {t('Realtid för hela Sverige: lokalt, regionalt och flyg.', 'Real time for all of Sweden: local, regional and flights.')}{' '}
        <a href="/" style={{ color: colors.text, fontWeight: 700 }}>
          {t('Se avgångar', 'See departures')}
        </a>
      </p>
    </main>
    </div>
  );
}
