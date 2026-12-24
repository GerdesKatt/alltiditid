import React, { useState } from 'react';
import type { BoardDirection, Departure } from '../lib/types';
import { compensationThreshold, isLongRoute } from '../lib/compensationRule.mjs';
import { compensationLink } from '../lib/compensation';
import Icon from './Icon';
import TrainStatsBox from './TrainStatsBox';
import { badgeLook, colors, fonts } from './styles';
import { COUNTDOWN_MAX_MIN, lineBadge, operatorShort, parseLocal, isAlarmDelay, rowLineName, shownDeviation, splitProduct } from '../lib/lineFormat';
import { lineLabel, trackLabel, useLang } from '../lib/i18n';
import { trackText } from '../lib/lineNames.mjs';
import { occupancyText } from '../lib/occupancy.mjs';
import { platformMinutes, walkVerdict } from '../lib/walk.mjs';
import { sameAsBoard } from '../lib/nextPick.mjs';
import { doorRange } from '../lib/punctuality.mjs';
import { modeMatches } from '../lib/modeMemory';
import type { ShareResult } from '../lib/share';

type Props = {
  item: Departure;
  direction: BoardDirection;
  now: number;
  isSelectedTrip: boolean;
  onSelectOnBoard: (item: Departure) => void;
  isMyTrip?: boolean;
  /** Saknas vid ankomster: Min resa gäller avgångar. */
  onToggleMyTrip?: (item: Departure) => void;
  /** Öppnar tågets hela resa (bara tåg med tågnummer). */
  onShowTrain?: (trainNumber: string) => void;
  /** Öppnar turens hela resa (buss, T-bana, spårvagn, båt). */
  onShowTrip?: (trip: { id: string; date: string }) => void;
  /** Tavlan är gammal (ingen anslutning): pricken släcks och tiderna tonas ned. */
  stale?: boolean;
  /** Gångtid till hållplatsen i minuter när "Hinner jag dit?" är på, annars null. */
  walkMinutes?: number | null;
  /** Med gångtid: den här hinner man inte till. Raden tonas ned. */
  unreachable?: boolean;
  /** Inställd: nästa avgång som tar en dit i stället. */
  alternative?: Departure | null;
  /** Raden fälldes ut. */
  onOpen?: (item: Departure) => void;
  /** Styrd utfällning: tavlan håller reda på vilken rad som är öppen, så att bara en är det åt gången. */
  open?: boolean;
  /** Tryck på raden när utfällningen styrs utifrån. Knappen skickas med så att tavlan kan hålla raden still. */
  onToggle?: (item: Departure, button: HTMLButtonElement) => void;
  /** Dela avgången (text och länk till tavlan). */
  onShare?: (item: Departure) => Promise<ShareResult>;
  /** Filtret Tåg: fjärr- och regionaltåg med klockslaget stort, som på biljetten. */
  clockFirst?: boolean;
  /** Tavlans namn, så att delhållplatsen inte upprepas när den är samma plats. */
  boardName?: string;
  /** "Brukar gå 3 min sent lördagar kl. 11." ur vår egen historik. */
  usuallyLate?: string;
  /** Marginalen för bytet från Mitt tåg, när raden är anslutningen. */
  transferNote?: { text: string; urgent: boolean } | null;
};

/** Länkarna under strecket i en utfälld rad: text med understrykning, som i Nästa-kortet. */
const rowLink: React.CSSProperties = {
  minHeight: '44px',
  padding: 0,
  border: 'none',
  background: 'none',
  color: colors.text,
  fontSize: 'var(--fs-2)',
  fontWeight: 700,
  textDecoration: 'underline',
  textUnderlineOffset: '3px',
  cursor: 'pointer',
};

/** Beskedet visas bara för avgångar inom den här tiden; längre fram spelar gångtiden ingen roll än. */
const WALK_HORIZON_MIN = 60;

/** Jag är ombord visas för avgångar som går inom så här många minuter, eller redan har gått. */
const ONBOARD_HORIZON_MIN = 15;


/**
 * En avgång. Störst är hur länge det är kvar ("3 min"), sedan destination och linje.
 * Avvikelser (försenad, inställd, bara tidtabell) syns; "i tid" behöver inget märke.
 * Ett tryck på raden visar mer: operatör, "Jag är ombord" och ersättning.
 */
export default function DepartureRow({
  item,
  direction,
  now: nowProp,
  isSelectedTrip,
  onSelectOnBoard,
  isMyTrip = false,
  onToggleMyTrip,
  onShowTrain,
  onShowTrip,
  stale = false,
  walkMinutes = null,
  unreachable = false,
  alternative = null,
  onOpen,
  onShare,
  clockFirst = false,
  boardName = '',
  transferNote = null,
  usuallyLate = '',
  open: openProp,
  onToggle,
}: Props) {
  const [openLocal, setOpenLocal] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openLocal;
  const [shareNote, setShareNote] = useState<'' | 'copied' | 'failed'>('');
  const { lang, t } = useLang();
  const line = lineLabel(item.line, lang);
  // En eller två minuter sent visas som väntad tid ('11:11 → 11:12'), inte som larm.
  const isDelayed = isAlarmDelay(item);
  const isCancelled = item.status === 'cancelled';
  const onlySchedule = !isCancelled && !isDelayed && item.hasRealtime === false;
  // Realtid är normalfallet och får inget märke. Bara undantaget syns: tidtabellstider är grå med "tidtabell".
  const newTime = isDelayed ? item.newTime || item.estimatedTime : '';
  // Väntad klocktid: ny tid om försenad, annars prognosen (kan vara en minut eller två från tidtabellen).
  const clock = newTime || (!isCancelled && item.estimatedTime) || item.scheduledTime;
  const early = !isCancelled && !isDelayed ? item.earlyMinutes || 0 : 0;

  const expected = parseLocal(item.expectedAt);
  // Raderna räknar i hela minuter: källorna ger inte sekunder (Apple-juryn, runda 2, punkt 1).
  const now = nowProp;
  const minutesLeft = expected !== null ? Math.floor((expected - now) / 60000) : null;
  const bigTime = isCancelled
    ? item.scheduledTime
    : minutesLeft === null || minutesLeft >= COUNTDOWN_MAX_MIN
    ? clock
    : minutesLeft <= 0
    ? t('Nu', 'Now')
    : `${minutesLeft} min`;
  // En enhet i tidskolumnen: minuter kvar för alla trafikslag. Bara i filtret Tåg visas bokade tåg
  // (fjärr- och regionaltåg) som på stationsskylten och biljetten: ordinarie tid stort, nedräkningen smått.
  // Pågatåg/Krösatåg räknas som tåg här också, så att kolumnen har en enhet (veckosvepet 14 dec).
  const booked = clockFirst && modeMatches(item, 'train');
  const countdown =
    minutesLeft === null || minutesLeft >= COUNTDOWN_MAX_MIN
      ? ''
      : minutesLeft <= 0
      ? t('nu', 'now')
      : t(`om ${minutesLeft} min`, `in ${minutesLeft} min`);
  // Ordinarie tid → väntad tid, när de skiljer sig (t.ex. en buss 2 min sen: "18:35 → 18:37").
  const shifted = !isCancelled && !isDelayed && clock !== item.scheduledTime;

  // "Hinner jag dit?": gångtid plus tid ner till perrongen mot minuterna kvar.
  const walk =
    walkMinutes !== null && !isCancelled && !item.pending && minutesLeft !== null && minutesLeft < WALK_HORIZON_MIN
      ? walkVerdict(minutesLeft, walkMinutes, platformMinutes(item.transportMode))
      : null;
  const walkText = !walk
    ? ''
    : walk.kind === 'missed'
    ? t('Hinner inte', "Won't make it")
    : walk.kind === 'go'
    ? t('Gå nu', 'Leave now')
    : t(`Gå om ${walk.leaveIn} min`, `Leave in ${walk.leaveIn} min`);

  // Hela resan: tåg från Trafikverket (tågnummer), övriga från Trafiklab (tur).
  const showsTrain = Boolean(
    onShowTrain && item.trainNumber && (item.transportMode === 'train' || item.transportMode === 'commuter')
  );
  const showsTrip = Boolean(!showsTrain && onShowTrip && item.tripId && item.tripDate);
  const badge = lineBadge(item.line);
  const { product, place } = splitProduct(item.destination);
  const name = product || lineLabel(rowLineName(item, badge), lang);
  const towards = direction === 'arrivals' ? `${t('Från', 'From')} ${place}` : place;
  // Alltid "Spår 2" eller "Läge D", aldrig en ensam siffra.
  const details = [item.stopLabel, trackLabel(trackText(item.track, item.transportMode), lang)].filter(Boolean).join(' · ');
  // Spåret först i undertexten, så att det aldrig är det som klipps bort på en smal telefon
  // ("Spår 3 · Röda linjen · T-Centralen", UX-revisionen, fynd 4).
  // Delhållplatsen bara när den är en annan plats än tavlan ("City", inte "T-Centralen" på Stockholm C).
  const ownLabel = item.stopLabel && !sameAsBoard(item.stopLabel, boardName) ? item.stopLabel : '';
  const trackShown = trackLabel(trackText(item.track, item.transportMode), lang);
  // Spårbytet syns: det gamla spåret struket och det nya i fet stil, i tio minuter (del 2, idé 3).
  const trackBefore = item.previousTrack && trackShown ? trackLabel(trackText(item.previousTrack, item.transportMode), lang) : '';
  // Tåg: "via Hallsberg" som på perrongskylten (Trafikverket ViaToLocation).
  const via = (item.transportMode === 'train' || item.transportMode === 'commuter') && item.viaStops?.length ? `via ${item.viaStops[0]}` : '';
  const sublineRest = [name, via, ownLabel, item.booking ? t('Beställs i förväg', 'Book in advance') : ''].filter(Boolean).join(' · ');
  const subline = trackBefore ? (
    <>
      <span className="track-changed">
        {trackShown.replace(/\s.*$/, '')} <s className="track-old">{trackBefore.replace(/^\S+\s/, '')}</s>{' '}
        <span aria-hidden="true">→</span> <strong className="track-new">{trackShown.replace(/^\S+\s/, '')}</strong>
      </span>
      {sublineRest ? ` · ${sublineRest}` : ''}
    </>
  ) : (
    [trackShown, sublineRest].filter(Boolean).join(' · ')
  );
  // Utfälld rad: linjen med det namn raden redan använder ("SJ 574", inte "Tåg 574 · SJ AB"),
  // och bolaget bara om det inte redan står där ("Arlanda Express 7934", en gång).
  const fullLine = name && badge && !line.toLowerCase().includes(name.toLowerCase()) ? `${name} ${badge}` : line;
  const company = operatorShort(item.operator);
  const openInfo = [fullLine, company && !fullLine.toLowerCase().includes(company.toLowerCase()) ? company : '']
    .filter(Boolean)
    .join(' · ');
  // "Ny tid saknas" betyder bara något för ett tåg som står kvar, och där säger tidskolumnen det redan.
  const deviation = shownDeviation(item);
  const doors = deviation ? doorRange(deviation) : null;
  // Snabbtåg och nattåg går längre än 150 km: där börjar ersättningen först vid 60 min (EU-förordningen).
  const compensation =
    isCancelled ||
    (isDelayed && (item.delayMinutes || 0) >= compensationThreshold(isLongRoute({ product: item.line, operator: item.operator })));

  // Tidtabellstider: grå siffra och ordet "tidtabell" under, inget tilde.
  // Ett tåg som står kvar har ingen nedräkning: ordinarie tid under alla filter (inte "Nu" under Alla
  // och "10:51" under Tåg, UX-revisionen, fynd 2).
  const shownBig = booked || item.pending ? item.scheduledTime : bigTime;
  // Sent bokat tåg med känd ny tid som skiljer sig från den ordinarie.
  const lateBooked = booked && isDelayed && !!newTime && newTime !== item.scheduledTime;
  // "Nu" är rätt men går inte att hinna: mindre och i sten, så att den stora siffran
  // står på det man kan hinna med (Apple-juryn, punkt 3).
  const goingNow = !isCancelled && !item.pending && !booked && minutesLeft !== null && minutesLeft <= 0;
  const timeColor = isCancelled
    ? colors.textDim
    : isDelayed && booked
    ? colors.text // den ordinarie tiden står kvar; "Ny tid" är orange under
    : isDelayed
    ? colors.amber
    : onlySchedule || stale || goingNow
    ? colors.textDim
    : colors.text;

  // Status för skärmläsare, t.ex. "ordinarie 14:05" eller "försenad 5 min, ny tid 14:10, ordinarie 14:05".
  const spokenStatus = `${
    isCancelled
      ? `${t('inställd, ordinarie tid', 'cancelled, scheduled time')} ${item.scheduledTime}`
      : isDelayed
      ? `${t('försenad', 'delayed')}${item.delayMinutes ? ` ${item.delayMinutes} min` : ''}, ${t('ny tid', 'new time')} ${newTime}, ${t(
          'ordinarie',
          'scheduled'
        )} ${item.scheduledTime}`
      : `${
          booked
            ? countdown || t('ordinarie avgångstid', 'scheduled departure time')
            : `${t('ordinarie', 'scheduled')} ${item.scheduledTime}`
        }${shifted && !early ? `, ${t('väntas', 'expected')} ${clock}` : ''}${
          early ? `, ${early} ${t('min tidig, väntas', 'min early, expected')} ${clock}` : ''
        }${onlySchedule ? t(', enligt tidtabell', ', according to timetable') : ''}`
  }`;
  // Knappens namn: ett kort namn som börjar med det som syns först på raden (linjemärke och mål,
  // så att röststyrning hittar den, WCAG 2.5.3) och läses en gång, utan den synliga texten två gånger.
  const badgeText = lineLabel(badge, lang);
  const spokenTime = isCancelled ? '' : String(shownBig || '');
  const ariaLabel = [
    `${badgeText} ${towards}`,
    line && line !== badgeText ? line : '',
    spokenTime,
    spokenStatus,
    details,
    trackBefore ? `${t('nytt spår, var', 'new track, was')} ${trackBefore}` : '',
    deviation,
    walkText ? `${t('gångtid', 'walking')}: ${walkText}` : unreachable ? t('hinner inte med gångtiden', 'too soon with your walk') : '',
    transferNote ? `${t('ditt byte', 'your connection')}: ${transferNote.text}` : '',
    usuallyLate,
    item.occupancy ? occupancyText(item.occupancy, lang) : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div
      // Fick nyss en senare tid: raden lyser kort i signalton när den glider till sin nya plats (del 2, idé 4).
      // Rader man inte hinner till tonas med färg, inte opacitet: texten håller 4,5:1 (granskningen 29 nov, punkt 10).
      className={[item.justLater ? 'row-later' : '', unreachable && !open ? 'row-unreachable' : ''].filter(Boolean).join(' ') || undefined}
      style={{
        // Raderna glider till sin nya plats när listan ändras (View Transitions, lib/motion.ts).
        viewTransitionName: `dep-${item.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        // Klassen låter CSS ge rader som gått en egen utgång (glider åt vänster, globals.css).
        ...({ viewTransitionClass: 'dep' } as React.CSSProperties),
        // En rad i listan: tunn avdelare i stället för ett eget kort.
        backgroundColor: isSelectedTrip ? colors.selectedRowBg : colors.surface,
        borderBottom: `1px solid ${colors.border}`,
        boxShadow: isSelectedTrip ? `inset 4px 0 0 ${colors.accent}` : 'none',
      }}
    >
      <button
        type="button"
        className="press"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={(e) => {
          if (!open) onOpen?.(item);
          if (controlled) onToggle?.(item, e.currentTarget);
          else setOpenLocal((v) => !v);
        }}
        style={{
          width: '100%',
          display: 'flex',
          // Vid stor text hamnar tiden på en egen rad i stället för att klippas.
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '4px 12px',
          padding: '12px 14px',
          minHeight: '64px',
          border: 'none',
          background: 'none',
          color: colors.text,
          textAlign: 'left',
          cursor: 'pointer',
          font: 'inherit',
        }}
      >
        {/* Linjemärke */}
        <span
          style={{
            flexShrink: 0,
            // Samma bredd för upp till fyra siffror, så att målen bildar en rak kolumn.
            minWidth: '52px',
            padding: '4px 6px',
            boxSizing: 'border-box',
            borderRadius: 'var(--radius-badge)',
            // Tunnelbana, pendeltåg och spårvagn i Göteborg: kontur med linjens färg som streck till vänster.
            // Annan spårtrafik fylld, buss och båt med kontur. Inställda är grå.
            ...badgeLook(item, { cancelled: isCancelled }),
            fontFamily: fonts.display,
            fontWeight: 800,
            fontSize: 'var(--fs-2)',
            textAlign: 'center',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {lineLabel(badge, lang)}
        </span>

        {/* Destination och detaljer */}
        {/* Normal textstorlek: minst 5rem. Förstorad text (rot över 16 px): målet tar hela raden och tiden hamnar under. */}
        <span style={{ flex: '1 1 clamp(5rem, (1rem - 16px) * 1000, 7rem)', minWidth: 0 }}>
          <span
            style={{
              fontSize: 'var(--fs-3)',
              fontWeight: 700,
              color: isCancelled ? colors.textDim : colors.text,
              textDecoration: isCancelled ? 'line-through' : 'none',
              // Målet är andra frågan efter tiden: två rader hellre än "Västra hamnen vi…".
              overflow: 'hidden',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              // Långa ord bryts med bindestreck vid stavelsegräns ("Kungsträd-gården"), inte mitt i (N2).
              overflowWrap: 'break-word',
              hyphens: 'auto',
              lineHeight: 1.25,
            }}
          >
            {towards}
          </span>
          <span
            style={{
              display: 'block',
              fontSize: 'var(--fs-2)',
              // Smal Archivo i täta rader: "Spår 3 · Röda linjen" ryms utan att klippas.
              fontStretch: 'var(--stretch-tight)',
              color: colors.textDim,
              marginTop: '2px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              // Med gångbesked får raden brytas, så att spåret aldrig klipps (granskningen varv två, punkt 9).
              whiteSpace: walk ? 'normal' : 'nowrap',
            }}
          >
            {walk ? (
              // Gångbeskedet är en egen bricka med gubbe, så att det inte blandas ihop med avgångstiden.
              <span
                style={{
                  display: 'inline-block',
                  marginRight: '6px',
                  padding: '0 6px',
                  borderRadius: 'var(--radius-badge)',
                  backgroundColor:
                    walk.kind === 'go' ? colors.accentStrong : walk.kind === 'relax' ? colors.okBg : colors.surfaceRaised,
                  color: walk.kind === 'go' ? colors.onAccent : walk.kind === 'relax' ? colors.okText : colors.textDim,
                  fontWeight: 700,
                }}
              >
                <Icon name="walk" size={14} /> 
                {walkText}
              </span>
            ) : null}
            {transferNote ? (
              // Bytet från Mitt tåg: marginalen direkt på anslutningens rad (Vägen till 10, idé 18).
              <span
                style={{
                  display: 'inline-block',
                  marginRight: '6px',
                  padding: '0 6px',
                  borderRadius: 'var(--radius-badge)',
                  backgroundColor: transferNote.urgent ? 'transparent' : colors.okBg,
                  border: transferNote.urgent ? `1px solid ${colors.amber}` : 'none',
                  color: transferNote.urgent ? colors.amber : colors.okText,
                  fontWeight: 700,
                }}
              >
                {transferNote.text}
              </span>
            ) : null}
            {unreachable && !walk ? (
              // Skälet till att raden är nedtonad står med ord.
              <span style={{ fontWeight: 700 }}>{t('Hinner inte', "Won't make it")} · </span>
            ) : null}
            {subline}
          </span>
          {usuallyLate && !deviation ? (
            // Tyst rad i sten under undertexten: kan jag lita på tiden? (Vägen till 10, idé 12)
            <span style={{ display: 'block', marginTop: '2px', fontSize: 'var(--fs-1)', color: colors.textDim }}>{usuallyLate}</span>
          ) : null}
          {item.occupancy && !isCancelled ? (
            // Trängsel ombord just nu, tyst i sten; fullt i fet stil (GTFS Realtime, några län).
            <span style={{ display: 'block', marginTop: '2px', fontSize: 'var(--fs-1)', color: colors.textDim, fontWeight: item.occupancy === 'full' ? 700 : 400 }}>
              {occupancyText(item.occupancy, lang)}
            </span>
          ) : null}
          {deviation ? (
            // Avvikelsen är skälet att titta: egen rad, högst två, aldrig avklippt efter ett ord.
            <span
              style={{
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                marginTop: '2px',
                fontSize: 'var(--fs-2)',
                lineHeight: 1.3,
                color: colors.amber,
                fontWeight: 700,
              }}
            >
              {deviation}
            </span>
          ) : null}
          {doors ? (
            // Perrongskiss: var det korta tåget stannar längs perrongen (Vägen till 10, idé 13).
            <svg
              aria-hidden="true"
              width="120"
              height="10"
              viewBox="0 0 120 10"
              style={{ display: 'block', marginTop: '4px', overflow: 'visible' }}
            >
              <line x1="0" y1="8" x2="120" y2="8" stroke="currentColor" strokeWidth="1" style={{ color: colors.textDim }} />
              <rect
                x={((doors.from - 1) / doors.total) * 120}
                y="2"
                width={((doors.to - doors.from + 1) / doors.total) * 120}
                height="5"
                fill={colors.amber}
              />
            </svg>
          ) : null}
        </span>

        {/* Tid: minuter kvar störst */}
        <span style={{ flexShrink: 0, marginLeft: 'auto', textAlign: 'right' }}>
          <span
            style={{
              fontFamily: fonts.display,
              fontSize: goingNow ? 'var(--fs-3)' : 'var(--fs-5)',
              fontWeight: goingNow ? 700 : 800,
              letterSpacing: goingNow ? 0 : '-0.015em',
              lineHeight: goingNow ? '1.75rem' : undefined,
              fontVariantNumeric: 'tabular-nums',
              color: timeColor,
              textDecoration: isCancelled ? 'line-through' : 'none',
              whiteSpace: 'nowrap',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '6px',
            }}
          >
            {lateBooked ? (
              // Sent bokat tåg: ordinarie tid står kvar överstruken, den nya tiden är lika stor.
              <>
                <s style={{ color: colors.textDim, fontWeight: 700 }}>{item.scheduledTime}</s>
                <span style={{ color: colors.amber }}>{newTime}</span>
              </>
            ) : (
              shownBig
            )}
          </span>
          <span
            style={{
              display: 'block',
              fontSize: 'var(--fs-2)',
              fontWeight: 400,
              fontVariantNumeric: 'tabular-nums',
              color: isCancelled ? colors.cancelledText : isDelayed ? colors.amber : colors.textDim,
              whiteSpace: 'nowrap',
            }}
          >
            {isCancelled ? (
              t('Inställd', 'Cancelled')
            ) : item.pending ? (
              // Står kvar: med känd ny tid sägs den (1024 i Lund, ny tid 08:24), annars att den saknas.
              <span style={{ color: colors.amber, fontWeight: 700 }}>
                {isDelayed && newTime && newTime !== item.scheduledTime
                  ? item.directionType === 'arrivals'
                    ? t(`Inväntar ankomst · ${newTime}`, `Not arrived yet · ${newTime}`)
                    : t(`Inväntar avgång · ${newTime}`, `Not departed yet · ${newTime}`)
                  : t('Väntar på ny tid', 'Awaiting new time')}
              </span>
            ) : booked ? (
              // Bokat tåg: ordinarie tid står stort ovanför.
              <>
                {lateBooked ? (
                  <span style={{ fontWeight: 700 }}>{item.delayMinutes ? `+${item.delayMinutes} min` : t('Ny tid', 'New time')}</span>
                ) : isDelayed ? (
                  t('Försenad', 'Delayed')
                ) : (
                  ''
                )}
                {early ? <span style={{ color: colors.okText }}>{`${clock} · ${early} ${t('min tidig', 'min early')}`}</span> : ''}
                {early && countdown ? ' · ' : ''}
                {/* En eller två minuter efter tidtabellen: väntad tid utan larmfärg, så att raden och kortet säger samma minut. */}
                {shifted && !early && !isDelayed ? `${t('väntas', 'exp.')} ${clock}${countdown ? ' · ' : ''}` : ''}
                {isDelayed ? '' : countdown}
                {onlySchedule ? `${countdown ? ' · ' : ''}${t('tidtabell', 'timetable')}` : ''}
              </>
            ) : isDelayed ? (
              <>
                <s style={{ color: colors.textFaint }}>{item.scheduledTime}</s> {item.prelim ? `${t('ca', 'approx.')} ` : ''}{newTime}
                {item.delayMinutes ? ` +${item.delayMinutes}` : ''}
              </>
            ) : early ? (
              <span style={{ color: colors.okText }}>
                {item.scheduledTime} → {clock} · {early} {t('min tidig', 'min early')}
              </span>
            ) : bigTime === clock ? (
              // Långt fram står klockslaget redan stort.
              onlySchedule ? t('tidtabell', 'timetable') : null
            ) : (
              <>
                {item.scheduledTime}
                {shifted ? ` → ${clock}` : ''}
                {onlySchedule ? ` · ${t('tidtabell', 'timetable')}` : ''}
              </>
            )}
          </span>
        </span>
      </button>
      {isCancelled && alternative ? (
        // Alltid ett nästa steg: det inställda följs av vad man tar i stället.
        <p
          style={{
            margin: '-4px 14px 10px',
            padding: '8px 10px',
            borderRadius: 'var(--radius-control)',
            backgroundColor: colors.surfaceRaised,
            fontSize: 'var(--fs-2)',
            lineHeight: 1.35,
            color: colors.text,
          }}
        >
          <strong>{t('Ta istället:', 'Take instead:')}</strong>{' '}
          {lineLabel(alternative.line, lang)} {t('mot', 'to')} {alternative.destination} ·{' '}
          {alternative.newTime || alternative.estimatedTime || alternative.scheduledTime}
          {alternative.track ? ` · ${trackLabel(alternative.track, lang)}` : ''}
        </p>
      ) : null}
      {open ? (
        // Utfälld rad: en knapp (spara), två länkar. Namnet sägs en gång (Apple-juryn, punkt 6).
        <div
          className="expand-in"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            padding: '0 14px 14px 78px',
            fontSize: 'var(--fs-2)',
            color: colors.textDim,
          }}
        >
          <span>
            {openInfo}
            {onlySchedule ? t(' · Realtid kommer när avgången närmar sig.', ' · Real-time appears as departure approaches.') : ''}
          </span>
          {item.trainStats ? <TrainStatsBox stats={item.trainStats} /> : null}
          {onToggleMyTrip ? (
            <button
              type="button"
              className="press-fill"
              aria-pressed={isMyTrip}
              aria-label={`${isMyTrip ? t('Min resa', 'My trip') : t('Spara som min resa', 'Save as my trip')}: ${line} ${t(
                'mot',
                'to'
              )} ${item.destination}`}
              onClick={() => onToggleMyTrip(item)}
              style={{
                width: '100%',
                minHeight: '48px',
                padding: '0 14px',
                borderRadius: 'var(--radius-control)',
                // Sparad är rosé (det som är mitt), osparad är natt: den enda knappen i raden.
                border: 'none',
                backgroundColor: isMyTrip ? 'var(--rose)' : colors.accentStrong,
                color: isMyTrip ? 'var(--rose-ink)' : colors.onAccent,
                fontSize: 'var(--fs-3)',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {isMyTrip ? `✓ ${t('Min resa', 'My trip')}` : t('Spara som min resa', 'Save as my trip')}
            </button>
          ) : null}
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: '0 20px', borderTop: `1px solid ${colors.border}` }}>
            {/* Jag är ombord bara när det är rimligt: avgången går inom en kvart eller har gått.
                En öppnad rad längre fram får färre val (dream team 29 nov). */}
            {isSelectedTrip || direction === 'arrivals' || minutesLeft === null || minutesLeft <= ONBOARD_HORIZON_MIN ? (
            <button
              type="button"
              className="tap-44 row-link"
              aria-pressed={isSelectedTrip}
              aria-label={`${isSelectedTrip ? t('Vald resa', 'Selected trip') : t('Jag är ombord', "I'm on board")}: ${line} ${
                direction === 'arrivals' ? t('från', 'from') : t('mot', 'to')
              } ${item.destination} ${item.scheduledTime}`}
              onClick={() => onSelectOnBoard(item)}
              style={rowLink}
            >
              {isSelectedTrip ? `✓ ${t('Vald resa', 'Selected trip')}` : t('Jag är ombord', "I'm on board")}
            </button>
            ) : null}
            {showsTrain || showsTrip ? (
              <button
                type="button"
                className="tap-44 row-link"
                onClick={() =>
                  showsTrain
                    ? onShowTrain!(item.trainNumber!)
                    : onShowTrip!({ id: item.tripId!, date: item.tripDate! })
                }
                style={rowLink}
              >
                {t('Hela resan', 'Whole journey')}
              </button>
            ) : null}
            {onShare ? (
              <button
                type="button"
                className="tap-44 row-link"
                aria-label={`${t('Dela', 'Share')}: ${line} ${direction === 'arrivals' ? t('från', 'from') : t('mot', 'to')} ${item.destination} ${item.scheduledTime}`}
                onClick={async () => {
                  const result = await onShare(item);
                  if (result === 'copied' || result === 'failed') {
                    setShareNote(result);
                    window.setTimeout(() => setShareNote(''), 4000);
                  }
                }}
                style={rowLink}
              >
                {shareNote === 'copied' ? t('✓ Kopierad', '✓ Copied') : shareNote === 'failed' ? t('Gick inte att dela', "Couldn't share") : t('Dela', 'Share')}
              </button>
            ) : null}
          </span>
          {compensation ? (
            <a
              href={compensationLink(item.operator, item.line).url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.amber }}
            >
              {compensationLink(item.operator, item.line).name
                ? t(
                    `Rätt till ersättning? Så söker du hos ${compensationLink(item.operator, item.line).name}`,
                    `Entitled to compensation? How to claim from ${compensationLink(item.operator, item.line).name}`
                  )
                : t('Rätt till ersättning?', 'Entitled to compensation?')}
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
