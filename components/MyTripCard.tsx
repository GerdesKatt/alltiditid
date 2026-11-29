import CarInstead from './CarInstead';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Departure } from '../lib/types';
import type { MyTrip } from '../lib/myTrip';
import { clockFor, countdownFor, formatDistance, lineBadge, lineName, isAlarmDelay, parseLocal } from '../lib/lineFormat';
import { badgeLook, colors, fonts, labelStyle } from './styles';
import { platformMinutes, walkVerdict } from '../lib/walk.mjs';
import { lineLabel, trackLabel, useLang } from '../lib/i18n';
import { trackText } from '../lib/lineNames.mjs';
import { underTwoMinutes, timelineFill } from '../lib/countdown.mjs';
import { useLiveNow } from '../lib/useLiveNow';
import { useWakeLock } from '../lib/wakeLock';
import Icon from './Icon';
import { useTrivia } from '../lib/useTrivia';
import { useRain } from '../lib/useRain';
import { morphTransition } from '../lib/motion';
import { playChime } from '../lib/chime';
import { drawPoster, sharePoster } from '../lib/poster';
import { BYTE_MARGIN_EVENT, byteRowText, currentByteMargin, type ByteMargin } from '../lib/byte';
import { boardShareUrl, departureShareText, shareLink } from '../lib/share';
import { track } from '../lib/track';

type Props = {
  trip: MyTrip;
  next: Departure[];
  loading: boolean;
  now: number;
  /** Sant när tavlan nedanför redan visar resans hållplats. */
  showingStop: boolean;
  onShowStop: () => void;
  onRemove: () => void;
  /** Inställt utan ersättare: öppnar Min resa med målet ifyllt. */
  onPlan?: (to: string) => void;
  /** Nästa avgång är inställd: det man tar i stället. */
  alternative?: Departure | null;
  /** Inte sparad: ett förslag (den du brukar ta, eller nästa avgång). Visar Spara i stället för Ta bort. */
  auto?: 'habit' | 'next';
  onSave?: () => void;
  /** Förslaget valdes efter trafikslag och är inte den allra första avgången. */
  autoMode?: Departure['transportMode'];
  /** Gångtid till hållplatsen i minuter, när "Gångtid" är på. */
  walkMinutes?: number | null;
  /** Något annat på tavlan är försenat eller inställt: då är "Lugnt" en nyhet. */
  boardTrouble?: boolean;
  /** Senaste avgångstiden på tavlan (ms): hur långt fram tavlan räcker. */
  boardUntil?: number | null;
  /** Hållplatsens läge när gångtiden är på: för regnet (idé 17). */
  stopAt?: { lat: number; lon: number } | null;
  /** Kortet står på Hem: där syns ingen tavla, så kortet säger själv varifrån avgången går. */
  onHome?: boolean;
  /** Avståndet till hållplatsen i meter, när positionen finns. */
  stopDistance?: number | null;
  /** En tidigare tur av samma linje mot samma ort som väntar på ny tid. Kortet säger att den finns,
   *  så att kort och tavla inte ser ut att motsäga varandra (dream team 29 nov). */
  pendingEarlier?: Departure | null;
};

/**
 * "Min resa" överst: de tre nästa avgångarna för en sparad linje och riktning,
 * så att svaret på "när går nästa?" syns utan ett enda tryck.
 */
export default function MyTripCard({
  trip,
  next,
  loading,
  now,
  showingStop,
  onShowStop,
  onRemove,
  onPlan,
  alternative = null,
  auto,
  autoMode,
  onSave,
  walkMinutes = null,
  stopAt = null,
  boardTrouble = false,
  pendingEarlier = null,
  boardUntil = null,
  onHome = false,
  stopDistance = null,
}: Props) {
  const { lang, t } = useLang();
  const [shareNote, setShareNote] = useState<'' | 'copied' | 'failed'>('');
  const badge = lineBadge(trip.line);
  const name = lineLabel(lineName(trip.line, badge), lang);
  const nu = (label: string) => (label === 'Nu' ? t('Nu', 'Now') : label);
  const deviationRaw = next.find((d) => d.deviation)?.deviation;

  const spokenTimes = next
    .map((d) =>
      d.status === 'cancelled'
        ? `${d.scheduledTime} ${t('inställd', 'cancelled')}`
        : `${nu(countdownFor(d, now))}${
            isAlarmDelay(d)
              ? `, ${t('försenad, ny tid', 'delayed, new time')} ${clockFor(d)}`
              : d.status === 'delayed'
              ? `, ${t('väntas', 'expected')} ${clockFor(d)}`
              : ''
          }`
    )
    .join('; ');

  const [head, ...rest] = next;
  const look = badgeLook({ line: trip.line, transportMode: head?.transportMode, operator: head?.operator });
  const tripCancelled = head?.status === 'cancelled';
  // Plan B: är avgången inställd visar kortet direkt det du tar i stället, med siffra, spår och
  // tidslinje mot den nya avgången. Det är då appen behövs mest (Vägen till 10 del 2, idé 11).
  const planB = tripCancelled && alternative && !alternative.pending ? alternative : null;
  // "Inställd" står redan i plan B-raden: avvikelsen visas bara om den säger något mer.
  const deviation = planB && /^inställd\.?$/i.test(String(deviationRaw || '').trim()) ? undefined : deviationRaw;
  const shown = planB ?? head;
  const headCancelled = shown?.status === 'cancelled';
  const headDelayed = Boolean(shown && isAlarmDelay(shown));
  const headLate = shown?.status === 'delayed' && !headDelayed;
  const headSchedule = shown && !headCancelled && !headDelayed && shown.hasRealtime === false;
  const headAt = shown ? parseLocal(shown.expectedAt) : null;
  // De sista två minuterna tickar kortet varje sekund så att tidslinjen fylls mjukt. Siffran säger
  // "under 2 min": källorna ger hela minuter, så sekunder vore en falsk precision (juryn, runda 2).
  const liveNow = useLiveNow(now, headCancelled ? null : headAt);
  const headUnder = Boolean(shown && headAt !== null && !headCancelled && !shown.pending && underTwoMinutes(headAt - liveNow));
  const headBig = shown ? (headUnder ? '2 min' : nu(countdownFor(shown, liveNow))) : '';
  // Gå nu / Gå om X min / Hinner inte: samma regel som på tavlan.
  const verdict =
    shown && walkMinutes !== null && headAt !== null && !headCancelled
      ? walkVerdict(Math.floor((headAt - liveNow) / 60000), walkMinutes, platformMinutes(shown.transportMode))
      : null;
  // Strecket som tidslinje: fylls de sista tio minuterna före "gå senast" (med gångtid)
  // eller före avgången (utan). Varumärkets ornament blir svaret (Vägen till 10, idé 1).
  const deadline =
    shown && headAt !== null && !headCancelled
      ? headAt - (walkMinutes !== null ? (walkMinutes + platformMinutes(shown.transportMode)) * 60_000 : 0)
      : null;
  const fill = deadline !== null ? timelineFill(deadline - liveNow) : 0;

  // Telefonen vibrerar kort när beskedet blir "Gå nu" medan appen är öppen (idé 6). Ingen notis:
  // bara när gångtid är på och sidan syns, och bara i webbläsare som kan (Android).
  const lastKind = useRef<string | null>(null);
  const kind = verdict?.kind ?? null;
  useEffect(() => {
    const before = lastKind.current;
    lastKind.current = kind;
    if (kind !== 'go' || before !== 'relax' || typeof navigator === 'undefined' || document.hidden) return;
    try {
      navigator.vibrate?.([140, 90, 140]);
    } catch {
      // Ingen vibration i den här webbläsaren.
    }
    // Har man bett om uppläsning säger appen själv till när det är dags, efter ljudsignaturen
    // (del 2, idé 9 och 22). Ingen notis: bara medan sidan är öppen och syns.
    if (speechArmed()) {
      const text = `${t('Gå nu', 'Leave now')}. ${lineLabel(name || badge, lang)} ${t('mot', 'to')} ${trip.destination}.`;
      playChime().then(() => say(text));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // Repliken under strecket: med gångtid beskedet, utan gångtid lugnet eller kaffet (idé 10).
  const minutesLeft = headAt !== null ? Math.floor((headAt - liveNow) / 60000) : null;

  // Det synliga beskedet under siffran, med ord, för skärmläsare.
  const srTrack = shown?.track ? trackLabel(trackText(shown.track, shown.transportMode), lang) : '';
  const srVerdict = verdict
    ? verdict.kind === 'go'
      ? t('Gå nu', 'Go now')
      : verdict.kind === 'missed'
      ? t('Hinner inte', "Won't make it")
      : t(`Gå om ${verdict.leaveIn} min`, `Leave in ${verdict.leaveIn} min`)
    : '';
  const srStatus = !shown
    ? ''
    : [
        headCancelled
          ? ''
          : headDelayed || headLate
          ? `${t('Försenad', 'Delayed')}${shown.delayMinutes ? ` ${shown.delayMinutes} min` : ''}, ${t('ny tid', 'new time')} ${clockFor(shown)}`
          : headSchedule
          ? `${t('Enligt tidtabell', 'Scheduled')} ${clockFor(shown)}`
          : `${t(planB ? 'Går' : 'I tid', planB ? 'Departs' : 'On time')} ${clockFor(shown)}`,
        srTrack,
        srVerdict,
      ]
        .filter(Boolean)
        .join('. ') + '.';
  // Tröskeln som sägs av sig själv. Samma nyckel sägs inte två gånger.
  const threshold = !shown
    ? ''
    : headCancelled
    ? 'cancelled'
    : headDelayed
    ? `delayed-${shown.delayMinutes || 0}`
    : verdict?.kind === 'go'
    ? 'go'
    : minutesLeft !== null && minutesLeft <= 5 && minutesLeft >= 0
    ? 'five'
    : minutesLeft !== null && minutesLeft <= 10 && minutesLeft >= 0
    ? 'ten'
    : '';
  const [announce, setAnnounce] = useState('');
  const lastThreshold = useRef<string | null>(null);
  useEffect(() => {
    const before = lastThreshold.current;
    lastThreshold.current = threshold;
    // Första gången står beskedet redan i kortet: inget avbrott.
    if (before === null || before === threshold || !threshold) return;
    const who = `${lineLabel(name || badge, lang)} ${t('mot', 'to')} ${trip.destination}`;
    setAnnounce(
      threshold === 'cancelled'
        ? `${who}: ${t('inställd', 'cancelled')}.`
        : threshold.startsWith('delayed')
        ? `${who}: ${srStatus}`
        : threshold === 'go'
        ? `${t('Gå nu', 'Go now')}. ${who}${srTrack ? `, ${srTrack}` : ''}.`
        : `${who}: ${threshold === 'five' ? 5 : 10} min.`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threshold]);
  const after = planB ? null : rest[0];
  const nextIn = after && after.status !== 'cancelled' ? parseLocal(after.expectedAt) : null;
  const nextMin = nextIn !== null ? Math.max(1, Math.floor((nextIn - liveNow) / 60000)) : null;
  const calm = !headCancelled && !headDelayed && !deviation && next.every((d) => d.status !== 'cancelled' && !isAlarmDelay(d));
  // Raden under strecket, högst en: beskedet står redan i rutan bredvid siffran, så med gångtid
  // säger raden bara det rutan inte säger (vädret, eller när nästa går). Kortet ska inte trycka ner
  // tavlan: tre avgångar i första vyn även med gångtid (UX-revisionen runda 2, N1 och N3).
  const rain = useRain(walkMinutes !== null ? stopAt : null);
  const rainLine =
    rain?.wet && verdict && verdict.kind !== 'missed'
      ? rain.snow
        ? t('Snö inom en timme.', 'Snow within the hour.')
        : t('Regn inom en timme.', 'Rain within the hour.')
      : '';
  const line = !shown || headCancelled || shown.pending || planB
    ? ''
    : verdict
    ? verdict.kind === 'missed'
      ? nextMin !== null
        ? t(`Den väntar inte, men nästa går om ${nextMin}.`, `It won't wait, but the next leaves in ${nextMin}.`)
        : t('Den hinner du inte.', "You won't make that one.")
      : rainLine
      ? ''
      : verdict.kind === 'relax' && verdict.leaveIn > 12
      ? t('Du har tid för en kaffe.', 'You have time for a coffee.')
      : ''
    : minutesLeft !== null && minutesLeft > 12 && minutesLeft < 60
    ? t('Du har tid för en kaffe.', 'You have time for a coffee.')
    : calm && boardTrouble && minutesLeft !== null && minutesLeft >= 1
    ? // Lugnet sägs bara när det är en nyhet: annat på tavlan är sent eller inställt, din går i tid
      // (juryn, runda 2, punkt 2). En replik som alltid står där slutar man läsa.
      // Utan gångtid vet vi inte om man hinner: raden säger bara det vi vet (ChatGPT-panelerna, fynd 7).
      t('Din avgång går i tid.', 'Yours is on time.')
    : '';
  // Sista chansen: tavlan räcker minst en timme efter avgången och linjen har ingen fler där.
  const lastForAnHour = Boolean(shown && !headCancelled && headAt !== null && boardUntil !== null && boardUntil >= headAt + 60 * 60_000 && !rest.length);
  const lateEvening = (() => {
    const h = Number(new Date(liveNow).toLocaleTimeString('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit' }));
    return h >= 21 || h < 3;
  })();
  // Väntan får innehåll: kuriosan om platsen, bara när det dröjer (idé 9).
  const waitLong = minutesLeft !== null && minutesLeft > 8 && !headCancelled && !verdict;
  const trivia = useTrivia(trip.stopName, null, lang, waitLong);

  // Bytet i storläget (del 2, idé 13): är avgången den som Mitt tåg-kortet byter till står
  // marginalen i kortet och i storläget, så att båda stegen syns på ett ställe.
  const [byteMargin, setByteMargin] = useState<ByteMargin | null>(null);
  useEffect(() => {
    const sync = () => setByteMargin(currentByteMargin());
    sync();
    window.addEventListener(BYTE_MARGIN_EVENT, sync);
    return () => window.removeEventListener(BYTE_MARGIN_EVENT, sync);
  }, []);
  const byteNote =
    shown && byteMargin && shown.line === byteMargin.line && shown.scheduledTime === byteMargin.scheduledTime ? byteRowText(byteMargin, lang) : null;

  // Storläge: bara siffran, så stor det går (idé 21). Skärmen hålls tänd där och vid "Gå nu" (idé 15).
  const [big, setBig] = useState(false);
  // Storläget växer ur kortet: siffran glider till helskärm och tillbaka (del 2, idé 1).
  const numberRef = useRef<HTMLButtonElement>(null);
  const openBig = () => morphTransition(() => setBig(true), () => numberRef.current, () => document.querySelector('.big-view .big-view-number'), 'big-number');
  const closeBig = useCallback(
    () => morphTransition(() => setBig(false), () => document.querySelector('.big-view .big-view-number'), () => numberRef.current, 'big-number'),
    []
  );
  useWakeLock(big || kind === 'go');

  // Läs upp med webbläsarens egen talsyntes (idé 19). Knappen visas bara där den finns.
  const [canSpeak, setCanSpeak] = useState(false);
  useEffect(() => setCanSpeak(typeof window !== 'undefined' && 'speechSynthesis' in window), []);
  const spoken = head && shown
    ? [
        `${lineLabel(name || badge, lang)} ${t('mot', 'to')} ${trip.destination}`,
        planB
          ? `${t('inställd. Ta i stället', 'cancelled. Take instead')} ${lineLabel(planB.line, lang)} ${t('mot', 'to')} ${planB.destination}`
          : '',
        headCancelled
          ? t('inställd', 'cancelled')
          : spokenWhen(headAt, liveNow, clockFor(shown), t),
        headDelayed ? `${t('försenad, ny tid', 'delayed, new time')} ${clockFor(shown)}` : '',
        shown.track ? `${shown.previousTrack ? t('nytt spår', 'new track') + ', ' : ''}${trackLabel(trackText(shown.track, shown.transportMode), lang)}` : '',
        verdict
          ? verdict.kind === 'go'
            ? t('Gå nu.', 'Leave now.')
            : verdict.kind === 'missed'
            ? t('Den hinner du inte.', "You won't make it.")
            : t(`Gå om ${verdict.leaveIn} minuter.`, `Leave in ${verdict.leaveIn} minutes.`)
          : '',
      ]
        .filter(Boolean)
        .join(', ')
    : '';
  function say(text: string) {
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === 'en' ? 'en-GB' : 'sv-SE';
      synth.speak(u);
    } catch {
      // Talsyntesen svarade inte.
    }
  }
  function speak() {
    armSpeech();
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(spoken);
      u.lang = lang === 'en' ? 'en-GB' : 'sv-SE';
      u.rate = 1;
      synth.speak(u);
    } catch {
      // Talsyntesen svarade inte.
    }
  }
  // Spara bredvid siffran när det inte finns något besked i rutan (på bred skärm).
  // Gäller både Spara (Din avgång) och Ta bort (sparad resa på sin egen hållplats).
  const inlineSave = Boolean(showingStop && head);
  // Högst en rad under strecket: repliken eller vädret.
  const calmText = t('Din avgång går i tid.', 'Yours is on time.');
  const pendingText = pendingEarlier
    ? t(
        `Turen ${pendingEarlier.scheduledTime} mot ${pendingEarlier.destination} väntar på ny tid. Här står nästa med känd tid.`,
        `The ${pendingEarlier.scheduledTime} to ${pendingEarlier.destination} is awaiting a new time. This is the next with a known time.`
      )
    : '';
  const shownLine = pendingText && (!line || line === calmText) && !headCancelled && !planB ? pendingText : line;
  const note = shownLine ? (
    <strong style={{ color: verdict?.kind === 'missed' ? colors.amber : colors.text }}>{shownLine}</strong>
  ) : rainLine ? (
    <>
      {rainLine} <span style={{ color: colors.textDim }}>· SMHI</span>
    </>
  ) : null;
  // Varifrån: "från Herrängsplan · 180 m". På tavlan står hållplatsen redan som rubrik.
  const fromText = `${t('från', 'from')} ${trip.stopName}${stopDistance !== null ? ` · ${formatDistance(stopDistance)}` : ''}`;
  const label = (text: string) => (
    <span style={{ ...labelStyle, flexShrink: 0 }}>
      {text}
    </span>
  );

  return (
    <section
      // Gå nu: kortets rosé mörknar ett steg och stannar där, utan blink (del 2, idé 2).
      className={`invert hero-card${kind === 'go' ? ' hero-go' : ''}`}
      aria-label={`${auto ? t('Din avgång', 'Your departure') : t('Min resa', 'My trip')}: ${lineLabel(trip.line, lang)} ${t('mot', 'to')} ${trip.destination} ${t(
        'från',
        'from'
      )} ${trip.stopName}`}
      style={{
        marginBottom: '8px',
        padding: '12px 16px 12px',
        // På tavlan lika brett som tavlan under; annars en lagom läsbredd.
        maxWidth: showingStop ? undefined : '40rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px' }}>
        <span style={{ flex: '0 1 auto', minWidth: '7.5rem', fontSize: 'var(--fs-3)', fontWeight: 700, display: 'inline-flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px 8px' }}>
          {/* Linjebrickan i linjens färg, samma som på tavlan. */}
          <span
            style={{
              ...look,
              display: 'inline-block',
              minWidth: '40px',
              padding: '1px 6px',
              boxSizing: 'border-box',
              fontFamily: fonts.display,
              fontWeight: 800,
              fontSize: 'var(--fs-2)',
              textAlign: 'center',
            }}
          >
            {lineLabel(badge, lang)}
          </span>
          <span>
            {t('mot', 'to')} {trip.destination}
          </span>
          {name ? <span className="sr-only">, {name}</span> : null}
        </span>
        {/* Knapparna ligger alltid överst och etiketten alltid under, på alla bredder, så inget hoppar när texten eller bredden ändras. */}
        <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2, minWidth: 0, flexShrink: 0 }}>
        {/* De tre verktygen hålls ihop på en rad; bara etiketten får brytas. */}
        <span style={{ display: 'inline-flex', flexShrink: 0 }}>
        {/* Alla tre platserna finns alltid kvar, så knapparna står still när talet laddas eller avgångarna uppdateras. */}
        {(
          <button
            type="button"
            onClick={speak}
            disabled={!canSpeak || !head}
            aria-hidden={!canSpeak || !head ? true : undefined}
            tabIndex={!canSpeak || !head ? -1 : undefined}
            className="row-link"
            aria-label={t('Läs upp nästa avgång', 'Read the next departure aloud')}
            title={t('Läs upp. Säger också till när det är dags att gå.', 'Read aloud. Also tells you when it is time to leave.')}
            style={{ ...iconButton, visibility: canSpeak && head ? 'visible' : 'hidden' }}
          >
            <Icon name="speaker" size={18} />
          </button>
        )}
        {(
          // Dela avgången: "Buss 4 mot Radiohuset går 08:16 från Slussen." med länk till tavlan (tillväxtplanen, ändring 1).
          <button
            type="button"
            onClick={async () => {
              const result = await shareLink({
                title: `${trip.stopName} – ${t('avgångar i realtid', 'real-time departures')}`,
                text: departureShareText(shown || head, trip.stopName, lang),
                url: boardShareUrl({ id: trip.stopId, name: trip.stopName }),
              });
              if (result === 'shared' || result === 'copied') track('funktion', 0, 'dela_min_resa');
              if (result === 'copied' || result === 'failed') {
                setShareNote(result);
                window.setTimeout(() => setShareNote(''), 4000);
              }
            }}
            className="row-link"
            aria-label={shareNote === 'copied' ? t('Länken är kopierad', 'Link copied') : t('Dela avgången', 'Share the departure')}
            title={shareNote === 'copied' ? t('Länken är kopierad', 'Link copied') : t('Dela', 'Share')}
            disabled={!head}
            aria-hidden={!head ? true : undefined}
            tabIndex={!head ? -1 : undefined}
            style={{ ...iconButton, visibility: head ? 'visible' : 'hidden' }}
          >
            {shareNote === 'copied' ? <span aria-hidden="true" style={{ fontWeight: 800 }}>✓</span> : <Icon name="share" size={18} />}
          </button>
        )}
        {(
          // Storläget syns som en egen knapp, inte bara som en dold funktion på siffran (juryn, runda 2, punkt 4).
          <button
            type="button"
            onClick={openBig}
            className="row-link"
            aria-label={t('Storläge', 'Full screen')}
            title={t('Storläge', 'Full screen')}
            disabled={!head}
            aria-hidden={!head ? true : undefined}
            tabIndex={!head ? -1 : undefined}
            style={{ ...iconButton, visibility: head ? 'visible' : 'hidden' }}
          >
            <Icon name="expand" size={18} />
          </button>
        )}
        </span>
        {label(
          auto === 'habit'
            ? t('Du brukar ta', 'You usually take')
            : auto === 'next'
            ? nextLabel(autoMode, t)
            : t('Din avgång', 'Your departure')
        )}
        </span>
      </div>

      {showingStop && onHome ? (
        <p aria-hidden="true" style={{ margin: '2px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
          {fromText}
        </p>
      ) : null}

      {/* Skärmläsaren får hela beskedet som vanlig text: tid, läge, spår och Gå nu (granskningen 29 nov, punkt 11). */}
      <p className="sr-only">{next.length ? `${t('Nästa', 'Next')}: ${spokenTimes}. ${srStatus}` : ''}</p>
      {/* Bara trösklarna sägs av sig själva: 10 min, 5 min, Gå nu, försenad, inställd. Inte varje minut. */}
      <p className="sr-only" role="status" aria-live="polite">
        {auto ? '' : announce}
      </p>

      {!head ? (
        <p style={{ margin: '14px 0 4px', fontSize: 'var(--fs-3)', color: colors.textDim }}>
          {loading ? t('Hämtar avgångar…', 'Loading departures…') : t('Inga avgångar den närmaste tiden.', 'No departures in the near future.')}
        </p>
      ) : (
        <div>
          {planB && head ? (
            // Plan B: den inställda överst, i larmfärg, och sedan det du tar i stället i full storlek.
            <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-3)', color: colors.amber }}>
              <strong>
                {t('Inställd', 'Cancelled')} {head.scheduledTime}.
              </strong>{' '}
              <span style={{ color: colors.text }}>
                {t('Ta i stället', 'Take instead')} {lineLabel(planB.line, lang)} {t('mot', 'to')} {planB.destination}:
              </span>
            </p>
          ) : null}
          <div
            className="hero-big"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              marginTop: '6px',
              fontFamily: fonts.display,
              fontSize: 'var(--fs-6)',
              fontStretch: 'var(--stretch-head)',
              fontWeight: 800,
              // Proportionella siffror: fast bredd ger luft runt kolonet i den här storleken.
              fontVariantNumeric: 'proportional-nums',
              lineHeight: 0.95,
              letterSpacing: '-0.015em',
              // Siffran är alltid svart (ljust) eller ljus (mörkt): signalfärg bara i raden under strecket.
              color: headSchedule ? colors.textDim : colors.text,
              overflowWrap: 'anywhere',
            }}
          >
            {/* Ett tryck på siffran visar storläget (idé 21). */}
            <button
              type="button"
              onClick={openBig}
              aria-label={t('Visa nästa avgång i storläge', 'Show the next departure full screen')}
              className="big-open"
              style={{ flex: '1 1 auto', minWidth: 0, whiteSpace: inlineSave ? 'nowrap' : undefined }}
              ref={numberRef}
            >
              {/* Siffran rullar upp när den byts (av vid "minska rörelse"). */}
              {headUnder ? (
                <span aria-hidden="true" className="big-under">
                  {t('under', 'under')}{' '}
                </span>
              ) : null}
              <span aria-hidden="true" key={headBig} className="tick-in" style={{ fontSize: headBig.length > 6 || headUnder ? '0.8em' : undefined, textDecoration: headCancelled ? 'line-through' : undefined }}>
                {headBig}
              </span>
            </button>
            {inlineSave || verdict ? (
              // Spara och beskedet står till höger om siffran i stället för på egna rader: kortet blir
              // lika lågt med gångtid som utan, och tavlan får plats högre upp (N1).
              <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', alignSelf: 'flex-end', gap: '6px', flexShrink: 1, minWidth: 0, marginLeft: 'auto' }}>
                {inlineSave ? (
                  <button type="button" onClick={auto ? onSave : onRemove} className="save-inline tap-44" style={{ ...textButton, minHeight: verdict ? '28px' : textButton.minHeight, marginBottom: verdict ? 0 : '-10px', fontFamily: 'var(--font-text)', fontStretch: '100%', letterSpacing: 0, lineHeight: 1.2, fontVariantNumeric: 'normal', maxWidth: '10rem', textAlign: 'right' }}>
                    {auto ? t('Spara som min resa', 'Save as my trip') : t('Ta bort', 'Remove')}
                    {auto ? null : <span className="sr-only"> {t('min resa', 'my trip')}</span>}
                  </button>
                ) : null}
            {verdict ? (
                <span
                  aria-hidden="true"
                  // Ett besked, ingen knapp: text med gubbe, utan platta och ram (granskningen 29 nov, punkt 20).
                  style={{
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '6px 0',
                    color: verdict.kind === 'missed' ? colors.amber : colors.text,
                    fontFamily: fonts.display,
                    fontStretch: 'var(--stretch-wide)',
                    fontSize: 'var(--fs-1)',
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    lineHeight: 1,
                    textDecoration: 'none',
                  }}
                >
                  <Icon name={verdict.kind === 'missed' ? 'alert' : 'walk'} size={16} />
                  {verdict.kind === 'go'
                    ? t('Gå nu', 'Go now')
                    : verdict.kind === 'missed'
                    ? t('Hinner inte', "Won't make it")
                    : t(`Gå om ${verdict.leaveIn} min`, `Leave in ${verdict.leaveIn} min`)}
                </span>
              ) : null}
              </span>
            ) : null}
          </div>
          <div
            aria-hidden="true"
            style={{
              position: 'relative',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: '4px 12px',
              marginTop: '8px',
              paddingTop: '8px',
              borderTop: deadline !== null ? '1px solid var(--timeline-track)' : `1px solid ${colors.text}`,
              fontSize: 'var(--fs-2)',
            }}
          >
            {/* Strecket som tidslinje: fylls från vänster tills det är dags att gå. */}
            {deadline !== null ? (
              <>
                <span className="timeline-fill" style={{ width: `${(fill * 100).toFixed(2)}%` }} />
                {/* Målet i högerkanten: där är det dags att gå. */}
                <span className="timeline-end" />
              </>
            ) : null}
            <span style={{ color: headCancelled || headDelayed ? colors.amber : colors.text, fontWeight: headCancelled ? 700 : 400 }}>
              {headCancelled
                ? t('Inställd', 'Cancelled')
                : headDelayed
                ? `⚠ ${t('Försenad', 'Delayed')}${shown.delayMinutes ? ` +${shown.delayMinutes}` : ''} · ${t('ny tid', 'new time')} ${clockFor(shown)}`
                : headLate
                ? `${t('Väntas', 'Expected')} ${clockFor(shown)} · +${shown.delayMinutes} min`
                : headSchedule
                ? `${t('Enligt tidtabell', 'Scheduled')} · ${clockFor(shown)}`
                : `${t(planB ? 'Går' : 'I tid', planB ? 'Departs' : 'On time')} · ${clockFor(shown)}`}
              {shown.track && shown.previousTrack ? (
                // Spårbytet syns även här: gamla spåret struket, det nya i fet stil (del 2, idé 3).
                <>
                  {' · '}
                  <span className="track-changed">
                    {trackLabel(trackText(shown.track, shown.transportMode), lang).replace(/\s.*$/, '')}{' '}
                    <s className="track-old">{trackText(shown.previousTrack, shown.transportMode).replace(/^\S+\s/, '')}</s> →{' '}
                    <strong className="track-new">{trackText(shown.track, shown.transportMode).replace(/^\S+\s/, '')}</strong>
                  </span>
                </>
              ) : shown.track ? (
                ` · ${trackLabel(trackText(shown.track, shown.transportMode), lang)}`
              ) : (
                ''
              )}
            </span>
            {verdict && note ? (
              // Med gångtid står repliken eller vädret här i stället för Därefter: en rad mindre.
              <span>{note}</span>
            ) : !rest.length && !planB && lastForAnHour ? (
              // Sista chansen (del 2, idé 8): ingen fler den närmaste timmen, och tavlan räcker så långt.
              <span style={{ fontWeight: lateEvening ? 700 : 400, color: lateEvening ? colors.text : colors.textDim }}>
                {t('Ingen fler inom en timme', 'None for an hour after this')}
              </span>
            ) : rest.length && !planB ? (
              <span style={{ color: colors.textDim }}>
                {t('Därefter', 'Then')}{' '}
                {andList(
                  rest.map((d) => (d.status === 'cancelled' ? t('inställd', 'cancelled') : nu(countdownFor(d, now)))),
                  t('och', 'and')
                )}
              </span>
            ) : null}
          </div>
        </div>
      )}

      {note && !verdict ? <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-2)' }}>{note}</p> : null}
      {byteNote ? (
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', fontWeight: 700, color: byteNote.urgent ? colors.amber : colors.text }}>
          {t('Ditt byte:', 'Your connection:')} {byteNote.text}
        </p>
      ) : null}

      {trivia && waitLong ? (
        // Väntan får innehåll: en rad om platsen när det är mer än åtta minuter kvar (idé 9).
        <p className="clamp-2" style={{ margin: '4px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
          {t('Visste du?', 'Did you know?')} {trivia.text}
        </p>
      ) : null}

      {next[0]?.status === 'cancelled' && alternative && !planB ? (
        // Inställt: alltid ett nästa steg.
        <p style={{ margin: '10px 0 0', fontSize: 'var(--fs-3)', color: colors.amber }}>
          <strong>{t('Ta istället:', 'Take instead:')}</strong>{' '}
          {lineLabel(alternative.line, lang)} {t('mot', 'to')} {alternative.destination} ·{' '}
          {alternative.newTime || alternative.estimatedTime || alternative.scheduledTime}
        </p>
      ) : null}

      {next[0]?.status === 'cancelled' && !alternative ? (
        // Inget att ta i stället på tavlan: säg det, så att kortet inte slutar mitt i (granskningen 29 nov, punkt 2).
        <p style={{ margin: '10px 0 0', fontSize: 'var(--fs-2)' }}>
          {t(`Ingen annan avgång mot ${trip.destination} på tavlan just nu.`, `No other departure to ${trip.destination} on the board right now.`)}{' '}
          {onPlan ? (
            // Alltid ett nästa steg, även när bilraden saknas (granskningen varv två, punkt 3).
            <button type="button" onClick={() => onPlan(trip.destination)} className="row-link" style={{ minHeight: '44px', padding: 0, border: 'none', background: 'none', color: 'inherit', font: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>
              {t(`Sök annan resa till ${trip.destination}`, `Find another trip to ${trip.destination}`)}
            </button>
          ) : null}
        </p>
      ) : null}

      {next[0]?.status === 'cancelled' && next[0]?.transportMode === 'train' ? (
        <CarInstead stopId={trip.stopId} from={stopAt} destination={trip.destination} />
      ) : null}

      {deviation ? (
        <p
          style={{
            margin: '10px 0 0',
            color: colors.delayedText,
            fontSize: 'var(--fs-2)',
          }}
        >
          <span aria-hidden="true">⚠ </span>
          {deviation}
        </p>
      ) : null}

      {inlineSave ? (
        // Smal skärm: Ta bort får inte plats bredvid siffran och står här i stället. Spara finns i radens meny (N2).
        <div className={auto ? 'save-below' : 'save-below save-below-keep'} style={{ justifyContent: 'flex-end', marginTop: '6px', marginBottom: '-10px' }}>
          <button type="button" onClick={auto ? onSave : onRemove} style={textButton}>
            {auto ? t('Spara som min resa', 'Save as my trip') : t('Ta bort', 'Remove')}
          </button>
        </div>
      ) : (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0 12px', marginTop: '6px', marginBottom: '-10px' }}>
        {/* På hållplatsens egen tavla står namnet redan under kortet. */}
        {showingStop ? (
          <span />
        ) : (
          <span style={{ display: 'flex', alignItems: 'center', fontSize: 'var(--fs-2)', color: colors.textDim }}>
            {fromText}
          </span>
        )}
        <span style={{ display: 'flex', marginLeft: 'auto' }}>
          {!showingStop ? (
            <button type="button" onClick={onShowStop} style={textButton}>
              {t('Visa tavlan', 'Show board')}
            </button>
          ) : null}
          {auto ? (
            <button type="button" onClick={onSave} style={textButton}>
              {t('Spara som min resa', 'Save as my trip')}
            </button>
          ) : (
            <button type="button" onClick={onRemove} style={textButton}>
              {t('Ta bort', 'Remove')}
              <span className="sr-only"> {t('min resa', 'my trip')}</span>
            </button>
          )}
        </span>
      </div>
      )}

      {big && head ? (
        <BigView
          go={kind === 'go'}
          onClose={closeBig}
          badge={lineLabel(planB ? lineBadge(planB.line) : badge, lang)}
          look={planB ? badgeLook({ line: planB.line, transportMode: planB.transportMode, operator: planB.operator }) : look}
          destination={planB ? planB.destination : trip.destination}
          big={headBig}
          under={headUnder ? t('under', 'under') : ''}
          towards={t('mot', 'to')}
          onSpeak={canSpeak ? speak : undefined}
          speakLabel={t('Läs upp', 'Read aloud')}
          shareLabel={t('Dela som bild', 'Share as image')}
          byte={byteNote ? `${t('Ditt byte:', 'Your connection:')} ${byteNote.text}` : ''}
          byteUrgent={Boolean(byteNote?.urgent)}
          cancelled={headCancelled}
          status={
            headCancelled
              ? t('Inställd', 'Cancelled')
              : `${planB ? `${t('Inställd', 'Cancelled')} ${head.scheduledTime}. ${t('Ta', 'Take')} ${lineLabel(planB.line, lang)} · ` : ''}${
                  headDelayed || headLate ? t('Väntas', 'Expected') : t('Går', 'Departs')
                } ${clockFor(shown!)}${shown!.track ? ` · ${trackLabel(trackText(shown!.track, shown!.transportMode), lang)}` : ''}`
          }
          verdict={
            verdict
              ? verdict.kind === 'go'
                ? t('Gå nu', 'Go now')
                : verdict.kind === 'missed'
                ? t('Hinner inte', "Won't make it")
                : t(`Gå om ${verdict.leaveIn} min`, `Leave in ${verdict.leaveIn} min`)
              : headCancelled
              ? ''
              : headDelayed
              ? t('Försenad', 'Delayed')
              : headSchedule
              ? t('Enligt tidtabell', 'Scheduled')
              : t('I tid', 'On time')
          }
          fill={deadline !== null ? fill : null}
          closeLabel={t('Stäng', 'Close')}
          title={t('Nästa avgång', 'Next departure')}
        />
      ) : null}
    </section>
  );
}

/** "om 3 minuter", "nu" eller "klockan 11:42", för uppläsningen. */
function spokenWhen(at: number | null, now: number, clock: string, t: (sv: string, en: string) => string): string {
  if (at === null) return `${t('klockan', 'at')} ${clock}`;
  const s = Math.floor((at - now) / 1000);
  if (s < 30) return t('går nu', 'departing now');
  if (s < 120) return t('om under två minuter', 'in under two minutes');
  const m = Math.floor(s / 60);
  if (m >= 60) return `${t('klockan', 'at')} ${clock}`;
  return t(`om ${m} minuter`, `in ${m} minutes`);
}

/**
 * Storläget: Nästa-kortet i helskärm med bara det som behövs, siffran så stor det går.
 * För den som ser dåligt, på håll från ett bord, eller för att visa vännen bredvid.
 */
function BigView(props: {
  onClose: () => void;
  badge: string;
  look: React.CSSProperties;
  destination: string;
  big: string;
  under: string;
  towards: string;
  onSpeak?: () => void;
  speakLabel: string;
  shareLabel: string;
  byte: string;
  byteUrgent: boolean;
  cancelled: boolean;
  status: string;
  verdict: string;
  fill: number | null;
  closeLabel: string;
  title: string;
  /** Gå nu: samma färg som kortet. */
  go?: boolean;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const { onClose } = props;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Resten av sidan går inte att nå med Tab eller skärmläsare medan storläget är öppet.
    const self = closeRef.current?.closest('.big-view');
    const others = Array.from(document.body.children).filter((el) => el !== self && !el.hasAttribute('inert') && el.tagName !== 'SCRIPT');
    others.forEach((el) => el.setAttribute('inert', ''));
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      others.forEach((el) => el.removeAttribute('inert'));
      before?.focus?.();
    };
  }, [onClose]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={props.title} className={`hero-card big-view expand-in${props.go ? ' hero-go' : ''}`} onClick={onClose}>
      <button ref={closeRef} type="button" onClick={onClose} className="row-link big-view-close">
        {props.closeLabel}
      </button>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap', fontSize: 'var(--fs-5)', fontWeight: 700 }}>
        <span
          style={{
            ...props.look,
            display: 'inline-block',
            minWidth: '48px',
            padding: '2px 8px',
            fontFamily: fonts.display,
            fontWeight: 800,
            textAlign: 'center',
          }}
        >
          {props.badge}
        </span>
        <span>
          {props.towards} {props.destination}
        </span>
      </div>
      <div
        aria-live="off"
        className="big-view-number"
        // Så stor det går: bredden räcker för texten ("3 min", "11:42"), högst 42 % av höjden.
        style={{ textDecoration: props.cancelled ? 'line-through' : 'none', fontSize: `min(${Math.floor(140 / Math.max(2, props.big.length + (props.under ? 3 : 0)))}vw, 42vh)` }}
      >
        {props.under ? <span className="big-under">{props.under} </span> : null}
        <span key={props.big} className="tick-in">
          {props.big}
        </span>
      </div>
      <div style={{ position: 'relative', borderTop: `1px solid ${props.fill !== null ? 'var(--timeline-track)' : colors.text}`, paddingTop: '12px', fontSize: 'var(--fs-4)' }}>
        {props.fill !== null ? (
          <>
            <span className="timeline-fill" style={{ width: `${(props.fill * 100).toFixed(2)}%`, height: '6px', top: '-3.5px' }} />
            <span className="timeline-end" style={{ height: '11px', top: '-5px' }} />
          </>
        ) : null}
        {props.verdict ? <strong style={{ display: 'block', marginBottom: '6px', fontSize: 'var(--fs-5)' }}>{props.verdict}</strong> : null}
        {props.status}
        {props.byte ? (
          <strong style={{ display: 'block', marginTop: '6px', color: props.byteUrgent ? colors.amber : colors.text }}>{props.byte}</strong>
        ) : null}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 20px' }}>
      {props.onSpeak ? (
        // Läs upp även i storläget: samma knapp som i kortet, med text (juryn, runda 2, punkt 4).
        <button
          type="button"
          className="row-link big-view-speak"
          onClick={(e) => {
            e.stopPropagation();
            props.onSpeak?.();
          }}
        >
          <Icon name="speaker" size={22} /> {props.speakLabel}
        </button>
      ) : null}
      {/* Storläget som affisch (del 2, idé 10): en bild i Rosa betong att skicka till den som väntar. */}
      <button
        type="button"
        className="row-link big-view-speak"
        onClick={async (e) => {
          e.stopPropagation();
          const number = document.querySelector('.big-view .big-view-number');
          const family = number ? getComputedStyle(number).fontFamily : 'sans-serif';
          const theme = document.documentElement.getAttribute('data-theme');
          const dark = theme === 'dark' || (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
          const blob = await drawPoster(
            { badge: props.badge, towards: `${props.towards} ${props.destination}`, big: `${props.under ? `${props.under} ` : ''}${props.big}`, status: props.status, verdict: props.verdict, dark },
            family
          );
          if (blob) await sharePoster(blob, 'alltid-i-tid.png');
        }}
      >
        <Icon name="share" size={22} /> {props.shareLabel}
      </button>
      </div>
    </div>,
    document.body
  );
}

const iconButton: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  // 44 px egen yta var, utan överlapp (granskningen varv två, punkt 5).
  width: '44px',
  height: '44px',
  margin: '-12px 0 -12px 0',
  padding: 0,
  border: 'none',
  background: 'none',
  color: colors.text,
  cursor: 'pointer',
};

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

/** "Nästa tåg" när förslaget valts efter trafikslag, annars "Nästa avgång". */
function nextLabel(mode: Departure['transportMode'] | undefined, t: (sv: string, en: string) => string): string {
  switch (mode) {
    case 'train':
      return t('Nästa tåg', 'Next train');
    case 'commuter':
      return t('Nästa pendeltåg', 'Next commuter train');
    case 'subway':
      return t('Nästa tunnelbana', 'Next metro');
    case 'tram':
      return t('Nästa spårvagn', 'Next tram');
    case 'ferry':
      return t('Nästa båt', 'Next boat');
    case 'bus':
      return t('Nästa buss', 'Next bus');
    default:
      return t('Nästa avgång', 'Next departure');
  }
}

/** "15 och 30 min" i stället för "15 min, 30 min". */
function andList(items: string[], and: string): string {
  const unit = (x: string) => /^\d+ min$/.test(x);
  const all = items.every(unit);
  const parts = all ? items.map((x) => x.replace(/ min$/, '')) : items;
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]}` : parts[0] || '';
  return all ? `${joined} min` : joined;
}

/*
 * Läs upp Gå nu av sig själv (del 2, idé 22): ett tryck på högtalaren gäller resten av besöket.
 * Sparas bara i fliken (sessionStorage), så att en ny dag börjar tyst.
 */
const SPEECH_KEY = 'alltiditid:las-upp';
function armSpeech() {
  try {
    window.sessionStorage.setItem(SPEECH_KEY, '1');
  } catch {
    // Privat läge: uppläsningen gäller bara det här trycket.
  }
}
function speechArmed(): boolean {
  try {
    return window.sessionStorage.getItem(SPEECH_KEY) === '1' && 'speechSynthesis' in window;
  } catch {
    return false;
  }
}
