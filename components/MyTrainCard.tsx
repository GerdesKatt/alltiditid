import React, { useEffect, useState } from 'react';
import { myTrainFor } from '../lib/myTrain';
import type { MyTrain } from '../lib/myTrain';
import { arrivalAt, BYTE_EVENT, loadByte, publishByteMargin, storeByte, verdict } from '../lib/byte';
import { recordArrival, recordArrivalWeek } from '../lib/receipts';
import type { Connection, SavedByte } from '../lib/byte';
import { colors, fonts } from './styles';
import { compensationLink } from '../lib/compensation';
import { isLongRoute, routeKm } from '../lib/compensationRule.mjs';
import { transitClaim } from '../lib/claims.mjs';
import { savePassTrip } from '../lib/passStore';
import { dropEstimatedClaim, saveClaim } from '../lib/claimStore';
import ClaimBox from './ClaimBox';
import { trainClaimId } from './TripClaim';
import { buildArrivalMessage, pickupLink } from '../lib/arrivalMessage.mjs';
import { track } from '../lib/track';
import TellFriend from './TellFriend';
import ArrivalStats from './ArrivalStats';
import { lineLabel, trackLabel, trainPosition, useLang } from '../lib/i18n';
import { trainLive } from '../lib/trainLive.mjs';

type Part = { scheduled: string; estimated?: string; actual?: string; delay: number };
type Stop = { name: string; signature?: string; lat?: number; lon?: number; arrival?: Part; departure?: Part; passed?: boolean; cancelled?: boolean };
type Journey = { number: string; date?: string; product: string; operator?: string; to?: string; position?: string; stops: Stop[] };

const smallButton: React.CSSProperties = {
  minHeight: '44px',
  padding: '0 14px',
  borderRadius: 'var(--radius-control)',
  border: `1px solid ${colors.borderStrong}`,
  backgroundColor: colors.surface,
  color: colors.text,
  fontSize: 'var(--fs-2)',
  fontWeight: 700,
  cursor: 'pointer',
};

/**
 * Mitt tåg under Min resa: läge, ankomst, om man hinner det sparade bytet,
 * och rätten till ersättning när tåget kommit fram sent.
 */
export default function MyTrainCard({
  train,
  onOpen,
  onPickByte,
  onRemove,
  onPlan,
}: {
  train: MyTrain;
  onOpen: () => void;
  /** Öppnar tågets resa för att välja station och byte. */
  onPickByte: () => void;
  onRemove: () => void;
  /** Inställt tåg: öppnar Min resa med målet ifyllt. */
  onPlan?: (to: string) => void;
}) {
  const { lang, t } = useLang();
  const [journey, setJourney] = useState<Journey | null>(null);
  const [byte, setByte] = useState<SavedByte | null>(null);
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [transfer, setTransfer] = useState(4);
  const [notFound, setNotFound] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    function load() {
      fetch(`/api/trafik?action=train&number=${encodeURIComponent(train.number)}${train.date ? `&date=${train.date}` : ''}`)
        .then(async (res) => ({ ok: res.ok, status: res.status, data: res.ok ? await res.json() : null }))
        .then(({ ok, status, data }) => {
          if (!active) return;
          if (ok && data) {
            setJourney(data);
            setNotFound(false);
            setFailed(false);
          } else if (status === 404) {
            setNotFound(true);
          } else {
            setFailed(true);
          }
        })
        .catch(() => active && setFailed(true));
      if (active) setByte(loadByte(train.number));
    }
    load();
    // Bytet sparas i tågets resa: visa det här direkt.
    const onByte = () => active && setByte(loadByte(train.number));
    window.addEventListener(BYTE_EVENT, onByte);
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 60_000);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener(BYTE_EVENT, onByte);
    };
  }, [train.number]);

  const last = journey?.stops[journey.stops.length - 1];
  const byteStop = byte ? journey?.stops.find((s) => s.name === byte.station) : undefined;
  const offStop = train.off ? journey?.stops.find((s) => s.name === train.off) : undefined;
  const target = byteStop || offStop || last;
  // Inställt dit man ska, eller på alla stopp som är kvar: då finns ingen ankomst att visa eller dela
  // (granskningen varv två: kortet sade "Framme 13:33" om ett inställt tåg).
  const left = journey ? journey.stops.filter((s) => !s.passed) : [];
  const trainCancelled = Boolean(journey && (target?.cancelled || (left.length > 0 && left.every((s) => s.cancelled))));
  // Stopp, kortad resa eller buss på vägen dit (simuleringen 8 dec 2026: kortet sade
  // "Framme i Lund C 17:40" medan tåget stod still med "Invänta tid").
  const tl = journey && target && journey.stops[0] ? trainLive(journey.stops, journey.stops[0].name, target.name) : null;
  const shortTurn = Boolean(tl?.endsAt && target?.cancelled);
  const tlWhy = tl?.reason ? ` ${tl.reason.charAt(0).toUpperCase()}${tl.reason.slice(1)}.` : '';
  const arr = target?.arrival;
  const shown = arr?.actual || arr?.estimated;
  const byteArrival = journey && byteStop ? arrivalAt(journey, byteStop) : '';

  // Hinner jag bytet? Räknas om när tågets väntade ankomst ändras.
  useEffect(() => {
    if (!byte || !byteArrival) {
      setConnections(null);
      return;
    }
    let active = true;
    fetch(
      `/api/trafik?action=connections&station=${encodeURIComponent(byte.station)}&arrival=${encodeURIComponent(
        byteArrival
      )}&train=${encodeURIComponent(train.number)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setTransfer(Number(data.transfer) || 4);
        setConnections(Array.isArray(data.departures) ? data.departures : []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [byte, byteArrival, train.number]);

  const savedConn =
    byte && connections
      ? connections.find((c) => c.line === byte.line && c.scheduledTime === byte.scheduledTime) || null
      : null;
  const v = savedConn ? verdict(savedConn, transfer, lang) : null;
  const verdictColor = !v ? colors.textDim : v.tone === 'miss' ? colors.cancelledText : v.tone === 'tight' ? colors.amber : colors.okText;

  // Ersättning: tågets hela sträcka avgör regeln. Under 150 km från 20 min (svensk lag),
  // 150 km eller mer från 60 min (EU-förordningen), så att ingen på ett långt tåg lovas pengar för 25 min.
  const arrived = Boolean(arr?.actual) || Boolean(target?.passed);
  const lateBy = arr?.delay || 0;
  const longRoute = isLongRoute({ km: routeKm(journey?.stops || []), product: journey?.product, operator: journey?.operator });
  // Bolagets egen ansökan, när vi vet vilket bolag som kör tåget.
  const link = compensationLink(journey?.operator, journey?.product);
  const claimDate = journey?.date || train.date;
  const claimId = trainClaimId(train.number, claimDate);
  // Innan tåget har gått är en sen prognos inget att söka för än.
  const underway = Boolean(journey?.stops.some((s) => s.passed));
  const claim =
    journey && target && !tl?.unknown && (trainCancelled || underway)
      ? transitClaim({
          id: claimId,
          date: claimDate,
          what: `${journey.product} ${journey.number}`,
          to: target.name,
          sched: arr?.scheduled,
          actual: arrived ? shown || arr?.scheduled : '',
          late: lateBy,
          cancelled: trainCancelled,
          estimated: !arrived,
          long: longRoute,
          reason: tl?.reason,
          company: link.name,
          url: link.url,
        })
      : null;
  const claimKey = claim ? JSON.stringify(claim) : '';
  useEffect(() => {
    // Kortet försvinner nästa dag, men man har två månader på sig: kravet läggs i Min resa.
    if (claimKey) saveClaim(JSON.parse(claimKey));
    else if (arrived) dropEstimatedClaim(claimId);
  }, [claimKey, arrived, claimId]);

  // Dela ankomst: till den som hämtar, med stationen man kliver av på (inte bytet).
  const home = offStop || last;
  const homeArr = home?.arrival;
  const homeArrived = Boolean(homeArr?.actual) || Boolean(home?.passed);
  const shareText =
    journey && home && homeArr && !homeArrived
      ? buildArrivalMessage(
          {
            train: `${journey.product} ${journey.number}`,
            stop: home.name,
            scheduled: homeArr.scheduled,
            expected: homeArr.estimated,
            delay: homeArr.delay,
            // Hämta: den som får meddelandet ser tåget live och när hen ska åka.
            link: pickupLink({ number: journey.number, date: journey.date || '', signature: home.signature || '', stop: home.name }),
          },
          lang
        )
      : '';
  // Kvittot: framme där man skulle av, med klockslag och marginal, och resor räknade i webbläsaren (idé 7).
  const homeKey = journey && homeArrived ? `${journey.number}|${journey.date || ''}` : '';
  const [count, setCount] = useState(0);
  const [week, setWeek] = useState<{ total: number; onTime: number } | null>(null);
  const homeShown = homeArr?.actual || homeArr?.estimated || homeArr?.scheduled || '';
  const homeLate = homeArr?.delay && homeArr.delay > 0 ? Math.round(homeArr.delay) : 0;
  useEffect(() => {
    if (!homeKey) return;
    setCount(recordArrival(homeKey));
    // Veckans kvitto (del 2, idé 7): datumet är turens, annars dagens.
    const today = journey?.date || new Date().toLocaleDateString('sv-SE');
    setWeek(recordArrivalWeek(homeKey, today, homeLate));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeKey]);

  // Årspasset: framme eller inställt. Resmålet bara när man valt var man kliver av, annars är det tågets.
  // Pendeltågets station sparas inte: den kan peka ut var man bor. Ett kortat tåg räknas inte alls.
  const homeOff = Boolean(home?.cancelled);
  const passKey =
    journey && (homeOff ? !tl?.endsAt : homeKey)
      ? JSON.stringify({ id: claimId, date: claimDate, kind: 'train', what: train.number, from: '', to: /pendel/i.test(journey.product) ? '' : offStop?.name || '', late: homeOff ? null : homeLate, cancelled: homeOff })
      : '';
  useEffect(() => {
    if (passKey) savePassTrip(JSON.parse(passKey));
  }, [passKey]);

  // Bytet räknas på raden (idé 18): marginalen följer med till tavlan på bytesstationen.
  useEffect(() => {
    publishByteMargin(
      byte && savedConn
        ? { station: byte.station, line: byte.line, scheduledTime: byte.scheduledTime, margin: savedConn.margin, tone: v?.tone || 'ok', cancelled: savedConn.status === 'cancelled' }
        : null
    );
  }, [byte, savedConn, v?.tone]);
  useEffect(() => () => publishByteMargin(null), []);

  async function shareArrival() {
    track('funktion', 0, 'dela_ankomst');
    try {
      if (navigator.share) {
        await navigator.share({ text: shareText });
        return;
      }
    } catch (err) {
      // Avbruten delning: gör inget mer.
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      // Varken delning eller urklipp: inget att göra.
    }
  }

  // Gårdagens tåg (nattåget) visas tills det har kommit fram, sedan går kortet undan.
  if (journey && homeArrived && train.date && train.date < myTrainFor(train.number).date) return null;

  return (
    <section
      aria-label={`${t('Mitt tåg', 'My train')} ${train.number}`}
      style={{
        marginBottom: '14px',
        padding: '14px',
        borderRadius: 'var(--radius-card)',
        backgroundColor: colors.surface,
        border: `1px solid ${colors.border}`,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '-10px' }}>
        <span style={{ fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.textDim }}>{t('Mitt tåg', 'My train')}</span>
        <button
          type="button"
          onClick={onRemove}
          style={{ minHeight: '44px', padding: '0 4px 0 12px', marginRight: '-4px', border: 'none', background: 'none', color: colors.textDim, fontSize: 'var(--fs-2)', fontWeight: 700, cursor: 'pointer' }}
        >
          {t('Ta bort', 'Remove')}
          <span className="sr-only"> {t('mitt tåg', 'my train')}</span>
        </button>
      </div>

      <h2 style={{ margin: 0, fontFamily: fonts.display, fontSize: 'var(--fs-4)', fontWeight: 800 }}>
        {journey ? `${journey.product} ${journey.number}` : `${t('Tåg', 'Train')} ${train.number}`}
        {journey?.to ? <span style={{ fontWeight: 700, color: colors.textDim }}> {t('mot', 'to')} {journey.to}</span> : null}
      </h2>
      {shortTurn && target && tl ? (
        <p role="alert" style={{ margin: '6px 0 0', fontSize: 'var(--fs-3)', fontWeight: 700, color: colors.cancelledText }}>
          {t(`Tåget slutar i ${tl.endsAt}, ${target.name} är inställt.`, `The train ends at ${tl.endsAt}, ${target.name} is cancelled.`)}
          <span style={{ fontWeight: 400, color: colors.text }}>
            {tlWhy}{' '}
            {tl.departed
              ? t('Fråga personalen hur du kommer vidare.', 'Ask the staff how to continue.')
              : t('Kolla med tågbolaget hur du kommer vidare.', 'Check with the train company how to continue.')}
          </span>
        </p>
      ) : trainCancelled && target ? (
        <p role="alert" style={{ margin: '6px 0 0', fontSize: 'var(--fs-3)', fontWeight: 700, color: colors.cancelledText }}>
          {t(`Inställt till ${target.name}.`, `Cancelled to ${target.name}.`)}{' '}
          <span style={{ fontWeight: 400, color: colors.text }}>
            {t('Kolla med tågbolaget vilken avgång du får ta i stället.', 'Check with the train company which departure to take instead.')}
          </span>
        </p>
      ) : journey?.position ? (
        <p style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '6px 0 0', fontSize: 'var(--fs-3)', fontWeight: 700 }}>
          <span className="rt-dot" aria-hidden="true" />
          {trainPosition(journey.position, lang)}
        </p>
      ) : journey ? null : failed ? (
        <p role="alert" style={{ margin: '6px 0 0', fontSize: 'var(--fs-3)', color: colors.errorText }}>
          {t('Vi når inte Trafikverket just nu. Vi försöker igen varje minut.', "We can't reach Trafikverket right now. We try again every minute.")}
        </p>
      ) : notFound ? (
        <p role="alert" style={{ margin: '6px 0 0', fontSize: 'var(--fs-3)', color: colors.errorText }}>
          {t(
            `Hittar inget tåg ${train.number} i dag. Kontrollera numret på biljetten.`,
            `Can't find train ${train.number} today. Check the number on your ticket.`
          )}
        </p>
      ) : (
        <p style={{ margin: '6px 0 0', color: colors.textDim }}>{t('Hämtar tåget…', 'Loading the train…')}</p>
      )}
      {target && arr && !trainCancelled ? (
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-3)' }}>
          {arrived ? t('Kom fram till', 'Arrived at') : t('Framme i', 'Arrives at')} {target.name}{' '}
          {tl?.unknown && !arrived ? (
            <>
              <s style={{ color: colors.textDim }}>{arr.scheduled}</s>{' '}
              <strong style={{ color: colors.amber, whiteSpace: 'nowrap' }}>{t('ny tid saknas', 'no new time')}</strong>
            </>
          ) : shown && shown !== arr.scheduled ? (
            <>
              <s style={{ color: colors.textDim }}>{arr.scheduled}</s>{' '}
              <strong style={{ fontFamily: fonts.display, color: colors.amber, whiteSpace: 'nowrap' }}>
                {shown}
                {lateBy > 0 ? ` +${lateBy} min` : ''}
              </strong>
            </>
          ) : (
            <strong style={{ fontFamily: fonts.display }}>{arr.scheduled}</strong>
          )}
        </p>
      ) : null}
      {target && arr && !arrived && !trainCancelled && !tl?.unknown ? <ArrivalStats numbers={train.number} station={target.name} time={arr.scheduled} box /> : null}

      {tl && !arrived && !trainCancelled && !shortTurn && (tl.unknown || tl.busFrom || tl.noAlighting || (tl.reason && lateBy > 0)) ? (
        <p role="alert" style={{ margin: '4px 0 0', fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.amber }}>
          {tl.noAlighting
            ? t(`Tåget stannar i ${target.name}, men avstigning är inte tillåten.${tlWhy} Fråga personalen var du ska kliva av.`, `The train stops at ${target.name}, but you can't get off there.${tlWhy} Ask the staff where to get off.`)
            : tl.busFrom
            ? t(`Buss ersätter tåget efter ${tl.busFrom}.${tlWhy}`, `A bus replaces the train after ${tl.busFrom}.${tlWhy}`)
            : tl.unknown
            ? t(`Trafikverket har ingen ny tid än.${tlWhy} Vi kollar varje minut.`, `Trafikverket has no new time yet.${tlWhy} We check every minute.`)
            : tlWhy.trim()}
        </p>
      ) : null}
      {homeKey && homeShown && !trainCancelled ? (
        <div className="hero-card" style={{ margin: '10px 0 0', padding: '10px 12px' }} role="status">
          <strong style={{ display: 'block', fontFamily: fonts.display, fontSize: 'var(--fs-4)' }}>
            {t(`Framme ${homeShown}.`, `Arrived ${homeShown}.`)}{' '}
            {homeLate ? t(`${homeLate} min sent.`, `${homeLate} min late.`) : t('I tid.', 'On time.')}
          </strong>
          {week && week.total > 1 ? (
            <span style={{ fontSize: 'var(--fs-2)' }}>
              {t(`Den här veckan: ${week.onTime} av ${week.total} resor i tid.`, `This week: ${week.onTime} of ${week.total} trips on time.`)}
            </span>
          ) : count > 1 ? (
            <span style={{ fontSize: 'var(--fs-2)' }}>
              {t(`${count} resor framme med alltid i tid.`, `${count} trips completed with alltid i tid.`)}
            </span>
          ) : null}
        </div>
      ) : null}
      {homeKey && homeShown ? <TellFriend where="kvitto" /> : null}

      {/* Hinner jag bytet: svaret direkt på kortet. */}
      {byte ? (
        <div
          aria-live="polite"
          style={{
            margin: '10px 0 0',
            padding: '10px 12px',
            borderRadius: 'var(--radius-control)',
            border: `1px solid ${v && v.tone !== 'ok' ? verdictColor : colors.borderStrong}`,
          }}
        >
          <div style={{ fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.textDim }}>{t('Byte i', 'Change at')} {byte.station}</div>
          <div style={{ fontSize: 'var(--fs-3)', fontWeight: 700, marginTop: '2px' }}>
            {lineLabel(byte.line, lang)} {t('mot', 'to')} {byte.destination} {byte.scheduledTime}
          </div>
          <div style={{ fontFamily: fonts.display, fontSize: 'var(--fs-4)', fontWeight: 800, marginTop: '2px', color: verdictColor }}>
            {!connections
              ? t('Räknar…', 'Checking…')
              : v
              ? v.text || t('Ingen realtid för bytet', 'No live data for the connection')
              : t('Bytet finns inte längre på tavlan', 'The connection is no longer on the board')}
            {savedConn?.track ? (
              <span style={{ fontFamily: fonts.text, fontSize: 'var(--fs-2)', fontWeight: 400, color: colors.textDim }}> · {trackLabel(savedConn.track, lang)}</span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => storeByte(null)}
            style={{ minHeight: '44px', padding: 0, border: 'none', background: 'none', color: colors.textDim, fontSize: 'var(--fs-2)', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
          >
            {t('Ta bort bytet', 'Remove the connection')}
          </button>
        </div>
      ) : null}

      {claim ? <ClaimBox claim={claim} headline={!claim.cancelled} /> : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
        {notFound ? null : (
          <button type="button" onClick={onOpen} style={smallButton}>
            {t('Hela resan', 'Whole journey')}
          </button>
        )}
        {notFound || trainCancelled ? null : (
          <button type="button" onClick={onPickByte} style={smallButton}>
            {byte ? t('Ändra byte', 'Change connection') : t('Kolla ett byte', 'Check a connection')}
          </button>
        )}
        {trainCancelled && target && onPlan ? (
          <button type="button" onClick={() => onPlan(target.name)} style={smallButton}>
            {t(`Sök annan resa till ${target.name}`, `Find another trip to ${target.name}`)}
          </button>
        ) : null}
        {shareText && !trainCancelled ? (
          <button type="button" onClick={shareArrival} style={smallButton} aria-describedby={copied ? 'dela-ankomst-kopierat' : undefined}>
            {t('Dela ankomst', 'Share arrival')}
          </button>
        ) : null}
        {copied ? (
          <span id="dela-ankomst-kopierat" role="status" style={{ alignSelf: 'center', fontSize: 'var(--fs-2)', color: colors.okText, fontWeight: 700 }}>
            {t('Kopierat, klistra in i ett meddelande', 'Copied, paste it into a message')}
          </span>
        ) : null}
      </div>
    </section>
  );
}
