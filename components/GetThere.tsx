'use client';

import React, { useEffect, useRef, useState } from 'react';
import { colors } from './styles';
import { useLang } from '../lib/i18n';
import { track } from '../lib/track';
import type { PlannedTrip, PlanTrip } from '../lib/plannedTrip';
import type { Anchor } from '../lib/ticket.mjs';
import { clockOf, deadline, pickFeeder, at as ticketAt } from '../lib/ticket.mjs';
import { anchorFromTrip, stationBy, withAccess } from '../lib/getThere.mjs';
import { loadStopIndex } from '../lib/stopIndex';
import { stationByName } from '../lib/carInstead.mjs';
import { PICKUP_MARGIN, clock, earlierNotice, leaveByMs, leaveStage, steadyNext, type Steady } from '../lib/leaveBy.mjs';
import { eventText, type RoadEvent } from '../lib/roadEventText';
import { conditionText, type RoadCondition } from '../lib/roadConditionText';
import CarParkInfo, { type ChargerSpot, type ParkingSpot } from './CarParkInfo';

type Point = { lat: number; lon: number };
export type CarDrive = { minutes: number; delayMin: number | null; events: RoadEvent[]; roadCondition?: RoadCondition | null; parking?: ParkingSpot[]; chargers?: ChargerSpot[]; chargersFrom?: string; checkedAt: string | null };

const DRIVE_REFRESH_MS = 3 * 60_000;
const shortStation = (name: string) => name.replace(/\bCentralstation\b/, 'C');
/** Sant mellan valet "Bil eller skjuts" och att svaret visas, så att fokus kan följa med. */
let justChose = false;

function locate(): Promise<Point | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: Math.round(p.coords.latitude * 1000) / 1000, lon: Math.round(p.coords.longitude * 1000) / 1000 }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  });
}

const choice: React.CSSProperties = {
  flex: '1 1 0',
  minHeight: '48px',
  padding: '0 12px',
  borderRadius: 'var(--radius-control)',
  border: `1px solid ${colors.text}`,
  background: 'none',
  color: colors.text,
  fontSize: 'var(--fs-3)',
  fontWeight: 700,
  cursor: 'pointer',
};

/**
 * Frågan på en tågresa sparad för hand: "Hur tar du dig till Stockholm C?". Kollektivt planeras
 * baklänges som med en biljett, bil räknas med Hämtas motor (kö och händelser från Trafikverket).
 */
export function AccessQuestion({ planned, onUpdate }: { planned: PlannedTrip; onUpdate: (p: PlannedTrip) => void }) {
  const { t } = useLang();
  const [busy, setBusy] = useState<'' | 'transit' | 'car'>('');
  const [msg, setMsg] = useState('');
  const anchor = anchorFromTrip(planned.trip);
  if (!anchor) return null;

  async function transit() {
    if (!anchor) return;
    setBusy('transit');
    setMsg('');
    const pos = await locate();
    if (!pos) {
      setBusy('');
      setMsg(t('Fick ingen plats. Sök resan med Från i stället, eller välj bil.', 'No location. Search the trip with From instead, or pick car.'));
      return;
    }
    const by = clockOf(deadline(anchor));
    try {
      const res = await fetch('/api/trafik?action=plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: anchor.from, lat: pos.lat, lon: pos.lon, date: by.date, time: by.time, arrive: true, ticket: true }),
      });
      const data = await res.json();
      // 409: redan vid stationen, ingen resa dit behövs.
      if (res.status === 409) {
        onUpdate(withAccess(planned, null, { kind: 'transit' }));
        track('funktion', 0, 'resa_dit_kollektivt');
        return;
      }
      if (!res.ok) throw new Error(data.error || '');
      const pick = pickFeeder(data.trips as PlanTrip[], deadline(anchor), ticketAt(anchor.date, anchor.dep), Date.now());
      if (!pick || pick.none || !pick.main) {
        setMsg(t(`Härifrån hinner du inte till ${anchor.from} före ${anchor.dep} med kollektivtrafik.`, `From here you can't reach ${anchor.from} before ${anchor.dep} by public transport.`));
        return;
      }
      onUpdate(withAccess(planned, pick.main as PlanTrip, { kind: 'transit' }));
      track('funktion', 0, 'resa_dit_kollektivt');
    } catch {
      setMsg(t('Hittade ingen resa dit just nu. Försök igen om en stund.', 'Found no trip there right now. Try again shortly.'));
    } finally {
      setBusy('');
    }
  }

  async function car() {
    if (!anchor) return;
    setBusy('car');
    setMsg('');
    const [pos, index] = await Promise.all([locate(), loadStopIndex()]);
    const to = stationByName(index?.list, anchor.from);
    setBusy('');
    if (!pos) {
      setMsg(t('Fick ingen plats, så körtiden går inte att räkna.', "No location, so the driving time can't be worked out."));
      return;
    }
    if (!to) {
      setMsg(t(`Hittade inte ${anchor.from} på kartan.`, `Couldn't find ${anchor.from} on the map.`));
      return;
    }
    onUpdate(withAccess(planned, null, { kind: 'car', from: pos, to: { lat: to.lat, lon: to.lon } }));
    justChose = true;
    track('funktion', 0, 'resa_dit_bil');
  }

  return (
    <section role="group" aria-labelledby="till-stationen-fraga" style={{ margin: '14px 0 0', paddingTop: '12px', borderTop: `1px solid ${colors.border}` }}>
      <p id="till-stationen-fraga" style={{ margin: 0, fontSize: 'var(--fs-3)', fontWeight: 700 }}>
        {/* Samma korta namn som på raden under och på tavlan: "Stockholm C". */}
        {t(`Hur tar du dig till ${shortStation(anchor.from)}?`, `How are you getting to ${shortStation(anchor.from)}?`)}
      </p>
      <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
        <button type="button" onClick={transit} disabled={Boolean(busy)} style={choice}>
          {busy === 'transit' ? t('Söker…', 'Searching…') : t('Kollektivt', 'Public transport')}
        </button>
        <button type="button" onClick={car} disabled={Boolean(busy)} style={choice}>
          {busy === 'car' ? t('Räknar…', 'Working out…') : t('Bil eller skjuts', 'Car or a lift')}
        </button>
      </div>
      {msg ? <p style={{ margin: '8px 0 0', color: colors.amber, fontWeight: 700 }}>{msg}</p> : null}
      <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
        {t(
          `Då räknas när du ska gå eller åka, med ${anchor.margin} min på stationen. Platsen sparas bara i telefonen.`,
          `Then we work out when to leave, with ${anchor.margin} min at the station. Your location stays on your phone.`
        )}
      </p>
    </section>
  );
}

/**
 * Bil till tåget: körtid med kön nu och händelser på vägen, om var tredje minut de sista
 * fyra timmarna. Samma regel för klockslaget som Hämta och Flyg (lib/leaveBy.mjs).
 */
export function useCarLeave(planned: PlannedTrip, liveDep: string, now: number) {
  const access = planned.access;
  const anchor = planned.anchor as Anchor | undefined;
  const on = Boolean(access && access.kind === 'car' && access.from && access.to && anchor);
  const depMs = anchor ? ticketAt(anchor.date, anchor.dep) : 0;
  const watch = on && depMs - now < 4 * 3600_000 && depMs - now > -30 * 60_000;
  const [drive, setDrive] = useState<CarDrive | null>(null);
  const [steady, setSteady] = useState<Steady | null>(null);
  const key = on ? `${access!.from!.lat},${access!.from!.lon}/${access!.to!.lat},${access!.to!.lon}` : '';

  useEffect(() => {
    if (!watch || !access?.from || !access?.to) return;
    let alive = true;
    async function load() {
      try {
        const res = await fetch('/api/trafik?action=drive', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: access!.from, to: access!.to }),
        });
        const d = await res.json();
        if (!alive || !res.ok || !Number.isFinite(d.minutes)) return;
        setDrive({
          minutes: d.minutes,
          delayMin: Number.isFinite(d.delayMin) ? d.delayMin : null,
          events: Array.isArray(d.events) ? d.events : [],
          roadCondition: d.roadCondition && Number.isFinite(d.roadCondition.code) ? d.roadCondition : null,
          parking: Array.isArray(d.parking) ? d.parking : [],
          chargers: Array.isArray(d.chargers) ? d.chargers : [],
          chargersFrom: typeof d.chargersFrom === 'string' ? d.chargersFrom : undefined,
          checkedAt: typeof d.checkedAt === 'string' ? d.checkedAt : null,
        });
      } catch {
        // Nästa försök om en stund.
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
  }, [key, watch]);

  const target = anchor ? stationBy(anchor, liveDep) : null;
  const candidate = target !== null && drive ? leaveByMs({ targetMs: target, travelMin: drive.minutes + (drive.delayMin || 0), marginMin: PICKUP_MARGIN.station }) : null;
  useEffect(() => {
    if (candidate !== null) setSteady((s) => steadyNext(s, candidate, Date.now()));
  }, [candidate]);
  if (!on) return null;
  const leaveMs = steady ? steady.shownMs : null;
  return { drive, leaveMs, earlier: earlierNotice(steady, now), stage: leaveStage(leaveMs, now), watching: watch };
}

/** Raderna under "Åk senast": körtid, händelser på vägen och källan. */
export function CarDetails({
  car,
  station,
  margin,
  onChange,
}: {
  car: NonNullable<ReturnType<typeof useCarLeave>>;
  station: string;
  margin: number;
  onChange: () => void;
}) {
  const { lang, t } = useLang();
  // Efter valet "Bil eller skjuts" byts frågan mot svaret: fokus följer med hit i stället för att
  // hamna överst på sidan.
  const changeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!justChose) return;
    justChose = false;
    changeRef.current?.focus({ preventScroll: true });
  }, []);
  const d = car.drive;
  const total = d ? d.minutes + (d.delayMin || 0) : 0;
  return (
    <div style={{ marginTop: '6px', fontSize: 'var(--fs-2)' }}>
      {!car.watching ? (
        <p style={{ margin: 0, color: colors.textDim }}>
          {t('Med bil. Körtiden med trafik räknas de sista fyra timmarna före tåget.', 'By car. Driving time with traffic is worked out in the last four hours before the train.')}
        </p>
      ) : !d ? (
        <p style={{ margin: 0, color: colors.textDim }}>{t('Räknar körtiden…', 'Working out the driving time…')}</p>
      ) : (
        <>
          <p style={{ margin: 0, color: colors.textDim }}>
            {d.delayMin === null
              ? t(`Körtid ca ${d.minutes} min, utan trafik, plus ${PICKUP_MARGIN.station} min att parkera och ${margin} min på ${station}.`, `About ${d.minutes} min by car, without traffic, plus ${PICKUP_MARGIN.station} min to park and ${margin} min at ${station}.`)
              : d.delayMin > 0
              ? t(`Körtid ca ${total} min med trafiken nu (+${d.delayMin} min), plus ${PICKUP_MARGIN.station} min att parkera och ${margin} min på ${station}.`, `About ${total} min by car with traffic now (+${d.delayMin} min), plus ${PICKUP_MARGIN.station} min to park and ${margin} min at ${station}.`)
              : t(`Körtid ca ${d.minutes} min, ingen kö just nu, plus ${PICKUP_MARGIN.station} min att parkera och ${margin} min på ${station}.`, `About ${d.minutes} min by car, no queues right now, plus ${PICKUP_MARGIN.station} min to park and ${margin} min at ${station}.`)}
          </p>
          {d.events.length ? (
            <ul aria-label={t('På vägen', 'On the way')} style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
              {d.events.map((ev) => {
                const serious = (ev.kind === 'accident' || ev.kind === 'obstacle') && ev.severity >= 4;
                return (
                  <li key={ev.id} style={{ margin: '2px 0 0', fontWeight: serious ? 700 : 400, color: serious ? colors.amber : colors.text }}>
                    {serious ? <span aria-hidden="true">⚠ </span> : null}
                    {eventText(ev, lang)}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {d.roadCondition ? (
            // Väglaget (Trafikverket RoadCondition): bara när det är besvärligt, i fet orange vid is och snö.
            <p style={{ margin: '6px 0 0', fontWeight: d.roadCondition.code >= 3 ? 700 : 400, color: d.roadCondition.code >= 3 ? colors.amber : colors.text }}>
              {conditionText(d.roadCondition, lang)}
            </p>
          ) : null}
          {d.checkedAt ? (
            <p style={{ margin: '4px 0 0', color: colors.textDim }}>
              {d.events.length
                ? t(`Trafikverket, mest statliga vägar · ${d.checkedAt}`, `Swedish Transport Administration, mostly state roads · ${d.checkedAt}`)
                : t(`Inga olyckor eller hinder på vägen enligt Trafikverket · ${d.checkedAt}`, `No accidents or obstructions on the way, says the Swedish Transport Administration · ${d.checkedAt}`)}
            </p>
          ) : null}
          <CarParkInfo parking={d.parking} chargers={d.chargers} chargersFrom={d.chargersFrom} />
        </>
      )}
      {car.earlier !== null ? (
        <p role="status" style={{ margin: '6px 0 0', color: colors.amber, fontWeight: 700 }}>
          {t(`Tidigare än nyss, var ${clock(car.earlier)}.`, `Earlier than before, was ${clock(car.earlier)}.`)}
        </p>
      ) : null}
      <button type="button" ref={changeRef} onClick={onChange} style={{ minHeight: '44px', padding: 0, border: 'none', background: 'none', color: colors.text, fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>
        {t('Ändra hur du tar dig dit', 'Change how you get there')}
      </button>
    </div>
  );
}
