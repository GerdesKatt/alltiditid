'use client';

import React, { useEffect, useState } from 'react';
import type { Flight, SecurityQueue } from '../lib/types';
import { noteFlightTime, type MyFlight } from '../lib/myFlight';
import { flightClaim } from '../lib/claims.mjs';
import { saveClaim } from '../lib/claimStore';
import { flightCompensationLink } from '../lib/compensation';
import ClaimBox, { useStoredClaim } from './ClaimBox';
import { FlightCare, flightClaimId, useFlightRights } from './TripClaim';
import { airportByIata } from '../lib/flights.mjs';
import { gatePlan, gateStage, queueNowFor, typicalQueueFor } from '../lib/gateTime.mjs';
import { parseStockholm, stockholmMinute } from '../lib/sweTime.mjs';
import { BAG_PREF_EVENT, loadBagPref, storeBagPref } from '../lib/bagPref';
import { securityExplanation } from '../lib/gatePlanText';
import { clock, earlierNotice, steadyNext, type Steady } from '../lib/leaveBy.mjs';
import { savePassTrip } from '../lib/passStore';
import { flightStatus, useLang } from '../lib/i18n';
import { parseLocal } from '../lib/lineFormat';
import { colors, fonts } from './styles';
import Icon from './Icon';

const textButton: React.CSSProperties = {
  minHeight: '44px',
  padding: '0 0 0 14px',
  border: 'none',
  background: 'none',
  color: colors.text,
  fontSize: 'var(--fs-2)',
  fontWeight: 700,
  textDecoration: 'underline',
  textUnderlineOffset: '3px',
  cursor: 'pointer',
};

/**
 * Mitt flyg under Min resa: terminal, gate, boarding och när man senast bör vara vid
 * säkerhetskontrollen, från samma flygtavla som fliken Flyg (uppdateras varannan minut).
 */
export default function MyFlightCard({ saved, now, onRemove }: { saved: MyFlight; now: number; onRemove: () => void }) {
  const { lang, t } = useLang();
  const [flight, setFlight] = useState<Flight | null>(null);
  const [missing, setMissing] = useState(false);
  const [queues, setQueues] = useState<SecurityQueue[]>([]);
  // Kötiden hämtas efter flyget. Tills den är här räknas ingen fast tid, annars larmar kortet
  // "Tidigare än nyss" om sin egen första gissning.
  const [queuesSettled, setQueuesSettled] = useState(false);
  const [typicalSettled, setTypicalSettled] = useState(false);
  const airport = airportByIata(saved.airport);

  useEffect(() => {
    let active = true;
    function load() {
      fetch(`/api/trafik?action=flights&airport=${saved.airport}&direction=departures`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active || !data || !Array.isArray(data.flights)) return;
          const f = (data.flights as Flight[]).find((x) => x.flightId === saved.flightId && x.scheduledAt === saved.scheduledAt);
          setFlight(f || null);
          setMissing(!f);
        })
        .catch(() => {});
      if (airport?.waitTimes) {
        fetch(`/api/trafik?action=waittimes&airport=${saved.airport}`)
          .then((res) => res.json())
          .then((data) => active && setQueues(Array.isArray(data.queues) ? data.queues : []))
          .catch(() => {})
          .finally(() => active && setQueuesSettled(true));
      }
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 120_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [saved.airport, saved.flightId, saved.scheduledAt, airport?.waitTimes]);

  const f = flight;
  // Mycket sent eller inställt: vad man kan ha rätt till (EU 261/2004). Tavlan visar bara avgången.
  const flightLate = f?.status === 'delayed' ? f.delayMinutes || 0 : 0;
  const flightOff = f?.status === 'cancelled';
  const rights = useFlightRights(saved.airport, f?.placeIata, flightOff || flightLate >= 120);
  const claimLink = flightCompensationLink(f?.airlineIata || saved.flightId, flightOff);
  const claim = f
    ? flightClaim({
        id: flightClaimId(saved.flightId, saved.scheduledAt),
        date: saved.scheduledAt.slice(0, 10),
        what: saved.flightId,
        from: airport?.short || saved.airport,
        to: f.place || '',
        sched: saved.scheduledAt.slice(11, 16),
        actual: f.newTime || '',
        late: flightLate,
        cancelled: flightOff,
        estimated: !f.done,
        rights,
        company: claimLink.name,
        url: claimLink.url,
      })
    : null;
  const claimKey = claim ? JSON.stringify(claim) : '';
  useEffect(() => {
    if (claimKey) saveClaim(JSON.parse(claimKey));
  }, [claimKey]);
  // Har lyft eller är inställt: räknas i årspasset. Tavlan visar bara avgången, så förseningen är avgångens.
  const passKey =
    f && (f.done || flightOff)
      ? JSON.stringify({ id: flightClaimId(saved.flightId, saved.scheduledAt), date: saved.scheduledAt.slice(0, 10), kind: 'flight', what: saved.flightId, from: airport?.short || saved.airport, to: f.place || '', late: flightOff ? null : flightLate, cancelled: flightOff })
      : '';
  useEffect(() => {
    if (passKey) savePassTrip(JSON.parse(passKey));
  }, [passKey]);
  // Tavlan släpper flyget strax efter start: då gäller det sparade kravet.
  const stored = useStoredClaim(flightClaimId(saved.flightId, saved.scheduledAt));
  const shownClaim = claim || (f ? null : stored);
  const expectedAt = flightLate ? f?.expectedAt || '' : '';
  useEffect(() => {
    if (expectedAt) noteFlightTime(saved, expectedAt);
  }, [saved, expectedAt]);
  const departsAt = f ? parseLocal(f.expectedAt) : null;
  const soon = departsAt !== null && departsAt - now < 3 * 3600_000;
  const queueNow = f && soon ? queueNowFor(queues, f.terminal) : null;
  // Längre fram: den typiska kötiden ("Brukar vara") för terminalen timmen före avgång.
  const [typical, setTypical] = useState<number | null>(null);
  const day = saved.scheduledAt.slice(0, 10);
  const needTypical = Boolean(f) && !soon && Boolean(airport?.waitTimes);
  const terminal = f?.terminal;
  useEffect(() => {
    if (!needTypical || !f) return;
    let active = true;
    fetch(`/api/trafik?action=queueforecast&airport=${saved.airport}&date=${day}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => active && setTypical(typicalQueueFor(d, f)))
      .catch(() => active && setTypical(null))
      .finally(() => active && setTypicalSettled(true));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needTypical, saved.airport, day, terminal]);
  const usingTypical = queueNow === null && !soon && typical !== null;
  const [bags, setBags] = useState(false);
  useEffect(() => {
    const sync = () => setBags(loadBagPref());
    sync();
    window.addEventListener(BAG_PREF_EVENT, sync);
    return () => window.removeEventListener(BAG_PREF_EVENT, sync);
  }, []);
  const plan = f ? gatePlan(f, saved.airport, queueNow ?? (usingTypical ? typical : null), { bags }) : null;
  // Med väska är den stora tiden när väskan senast ska lämnas, så länge inlämningen är öppen.
  const bagsFirst = Boolean(plan?.atBagDropAt && stockholmMinute(now) <= plan.atBagDropAt);
  // Samma regel som Hämta och Min resa (lib/leaveBy.mjs): en tidigare tid direkt, en senare
  // först när den legat fast i två hämtningar, ingen skillnad under 3 min.
  const candidate = plan ? parseStockholm(bagsFirst ? plan.atBagDropAt! : plan.atSecurityAt) : null;
  const [steady, setSteady] = useState<Steady | null>(null);
  const queueReady = !airport?.waitTimes || !f || (soon ? queuesSettled : typicalSettled);
  useEffect(() => {
    if (candidate !== null && queueReady) setSteady((s) => steadyNext(s, candidate, Date.now()));
  }, [candidate, queueReady]);
  const atSecurity = steady ? clock(steady.shownMs) : (bagsFirst ? plan?.atBagDrop : plan?.atSecurity) || '';
  const earlier = earlierNotice(steady, now);
  const gateStatus = f ? flightStatus(lang === 'en' && f.gateTextEn ? f.gateTextEn : f.gateText, lang) : '';
  // Samma regel som på Flyg: ingen security-tid som redan passerat (UX-revisionen, fynd 1).
  const stage = f ? gateStage(f, plan, stockholmMinute(now)) : 'ok';

  const label: React.CSSProperties = {
    fontFamily: fonts.display,
    fontStretch: 'var(--stretch-wide)',
    fontSize: 'var(--fs-1)',
    fontWeight: 700,
    letterSpacing: '0.01em',
    color: colors.textDim,
  };
  const bigLine: React.CSSProperties = {
    fontFamily: fonts.display,
    fontSize: 'var(--fs-6)',
    fontStretch: 'var(--stretch-head)',
    fontWeight: 800,
    fontVariantNumeric: 'proportional-nums',
    lineHeight: 0.95,
    letterSpacing: '-0.015em',
    margin: '6px 0 0',
  };
  const depClock = f?.status === 'delayed' && f.newTime ? f.newTime : saved.scheduledAt.slice(11, 16);
  // Raden under strecket: terminal, gate och incheckning, som spår och läge i tågkortet.
  const facts = f
    ? [
        f.terminal ? `Terminal ${f.terminal}` : '',
        f.gate ? `Gate ${f.gate}` : t('Gate visas ca en timme före avgång', 'Gate shown about an hour before departure'),
        f.checkIn ? `${t('Incheckning disk', 'Check-in desk')} ${f.checkIn.replace(/(\d)\s*-\s*(\d)/g, '$1–$2')}` : '',
      ].filter(Boolean)
    : [];

  return (
    // Samma rosé-kort som Din avgång: ett kort, en stor rad, signalfärg bara när något är fel
    // (granskningen 29 nov, punkt 19).
    <section
      aria-label={`${t('Mitt flyg', 'My flight')} ${saved.flightId}`}
      className="invert hero-card"
      style={{ marginBottom: '8px', padding: '12px 16px', maxWidth: '40rem' }}
    >
      <p style={{ ...label, margin: 0 }}>
        {t('Mitt flyg', 'My flight')} · {airport?.short || saved.airport}
      </p>
      <h2 style={{ margin: '2px 0 0', fontSize: 'var(--fs-3)', fontWeight: 700 }}>
        {saved.flightId}
        {f?.place ? ` ${t('till', 'to')} ${f.place}` : ''} · {depClock}
      </h2>

      {f ? (
        <>
          {f.status === 'cancelled' ? (
            <>
              <p style={{ ...bigLine, fontSize: 'var(--fs-5)', lineHeight: 1.1, color: colors.cancelledText }}>
                <Icon name="alert" size={22} /> {t('Inställt', 'Cancelled')}
              </p>
              <p style={{ margin: '8px 0 0', paddingTop: '8px', borderTop: `1px solid ${colors.text}`, fontSize: 'var(--fs-2)' }}>
                {t('Flygbolaget bokar om dig. Kolla deras app eller sms.', 'The airline rebooks you. Check their app or text message.')}
              </p>
            </>
          ) : f.done ? (
            <p style={{ ...bigLine, fontSize: 'var(--fs-5)', lineHeight: 1.1 }}>{t('Har lyft. Trevlig resa.', 'Departed. Have a good trip.')}</p>
          ) : plan && stage !== 'ok' ? (
            <>
              <p style={{ ...bigLine, fontSize: 'var(--fs-5)', lineHeight: 1.1, color: colors.amber }}>
                <Icon name="alert" size={22} />{' '}
                {stage === 'closed'
                  ? t('Gaten är stängd', 'The gate is closed')
                  : f.gate
                  ? t(`Gå direkt till gate ${f.gate}`, `Go straight to gate ${f.gate}`)
                  : t('Gå direkt till gaten', 'Go straight to the gate')}
              </p>
              <p style={{ margin: '8px 0 0', paddingTop: '8px', borderTop: `1px solid ${colors.text}`, fontSize: 'var(--fs-2)' }}>
                {stage === 'closed'
                  ? t('Fråga flygbolaget om du inte hunnit fram.', 'Ask the airline if you have not made it.')
                  : t(`Tiden för säkerhetskontrollen har passerat. Gaten stänger ca ${plan.gateCloses}.`, `Security time has passed. The gate closes around ${plan.gateCloses}.`)}
              </p>
            </>
          ) : plan ? (
            <>
              <p style={{ ...label, margin: '10px 0 0' }}>{bagsFirst ? t('Lämna väskan senast', 'Drop your bag by') : t('Var vid security senast', 'Be at security by')}</p>
              <p style={{ ...bigLine, margin: '2px 0 0' }}>{atSecurity}</p>
              <div style={{ margin: '8px 0 0', paddingTop: '8px', borderTop: `1px solid ${colors.text}`, fontSize: 'var(--fs-2)' }}>
                {f.status === 'delayed' ? (
                  <div style={{ color: colors.amber, fontWeight: 700 }}>
                    <Icon name="alert" size={14} /> {t('Försenat', 'Delayed')} +{f.delayMinutes} min
                  </div>
                ) : null}
                {earlier !== null ? (
                  <div role="status" style={{ color: colors.amber, fontWeight: 700 }}>
                    <Icon name="alert" size={14} /> {t(`Tidigare än nyss, var ${clock(earlier)}.`, `Earlier than before, was ${clock(earlier)}.`)}
                  </div>
                ) : null}
                <div>{facts.join(' · ')}</div>
                <div>
                  {gateStatus && gateStatus !== `Gate ${f.gate}` ? `${gateStatus} · ` : ''}
                  {t('Boarding ca', 'Boarding ~')} {plan.boarding} · {t('gaten stänger ca', 'gate closes ~')} {plan.gateCloses}
                </div>
                {bagsFirst ? <div style={{ fontWeight: 700 }}>{t(`Sedan vid security senast ${plan.atSecurity}.`, `Then at security by ${plan.atSecurity}.`)}</div> : null}
                <div style={{ color: colors.textDim }}>
                  {securityExplanation(plan, usingTypical, t, t('Kötiden räknas in närmare avgång.', 'The queue is added closer to departure.'))}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', marginTop: '4px', fontWeight: 700, cursor: 'pointer' }}>
                  <input type="checkbox" checked={bags} onChange={(e) => storeBagPref(e.target.checked)} style={{ width: '22px', height: '22px', margin: 0, accentColor: 'currentColor' }} />
                  {t('Jag ska checka in väska', "I'm checking a bag")}
                </label>
              </div>
            </>
          ) : null}
          {plan && stage === 'ok' ? null : facts.length ? (
            <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-2)' }}>{facts.join(' · ')}</p>
          ) : null}
          {rights && !flightOff && !f.done && flightLate >= rights.care ? <FlightCare /> : null}
        </>
      ) : (
        <p style={{ margin: '10px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
          {missing && now > (parseStockholm(saved.expectedAt || saved.scheduledAt) ?? Infinity)
            ? // Tavlan tar bort flyget 15 min efter avgång; kortet ligger kvar några timmar (buggpanelen 28 dec 2026).
              t('Har lyft. Trevlig resa.', 'Departed. Have a good flight.')
            : missing
            ? t('Flyget syns inte på tavlan just nu. Det visas igen när Swedavia har det.', "The flight isn't on the board right now. It will show again once Swedavia lists it.")
            : t('Hämtar flyget…', 'Loading the flight…')}
        </p>
      )}

      {shownClaim ? <ClaimBox claim={shownClaim} headline={!flightOff} /> : null}

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px', marginBottom: '-10px' }}>
        <button type="button" onClick={onRemove} style={textButton}>
          {t('Ta bort', 'Remove')}
          <span className="sr-only"> {t('mitt flyg', 'my flight')}</span>
        </button>
      </div>
    </section>
  );
}
