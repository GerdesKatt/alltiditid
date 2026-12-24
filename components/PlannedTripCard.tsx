'use client';
import { AccessQuestion, CarDetails, useCarLeave } from './GetThere';
import { needsAccess, resetAccess } from '../lib/getThere.mjs';
import { clock } from '../lib/leaveBy.mjs';
import React, { useEffect, useRef, useState } from 'react';
import { colors, fonts } from './styles';
import { lineLabel, useLang } from '../lib/i18n';
import { dayLabel, isNear, type PlanLeg, type PlannedTrip, type PlanTrip } from '../lib/plannedTrip';
import { nextStep } from '../lib/tripStep.mjs';
import { LegRow, LineBadge, rideLabel, trackText } from './JourneyPlan';
import { at, atLive, lateMinutes, withAnchorLive, type Anchor } from '../lib/ticket.mjs';
import type { Flight } from '../lib/types';
import { spotName } from '../lib/stopText';
import { journeyLine } from '../lib/journeyLine.mjs';
import CarInstead from './CarInstead';
import TripClaim from './TripClaim';
import { savePassTrip } from '../lib/passStore';
import { tripFromPlan } from '../lib/yearPass.mjs';
import ArrivalStats, { legTrainNumbers } from './ArrivalStats';
import { LIVE_AFTER_ARRIVAL_MS, trainLive, type TrainLive } from '../lib/trainLive.mjs';
import { routeKm } from '../lib/compensationRule.mjs';
import { rideLiveFromTrip, ridesToFollow, withRidesLive } from '../lib/rideLive.mjs';
import { landing, pickArrival } from '../lib/flightLive.mjs';

type Ride = Extract<PlanLeg, { kind: 'ride' }>;

const LUGGAGE_KEY = 'alltiditid:bagage';
function loadLuggage(): boolean {
  try {
    return window.localStorage.getItem(LUGGAGE_KEY) === '1';
  } catch {
    return false;
  }
}
function storeLuggage(on: boolean) {
  try {
    if (on) window.localStorage.setItem(LUGGAGE_KEY, '1');
    else window.localStorage.removeItem(LUGGAGE_KEY);
  } catch {
    // Privat läge: valet gäller bara den här visningen.
  }
}

type Props = { planned: PlannedTrip; now: number; onRemove: () => void; onUpdate?: (p: PlannedTrip) => void };

type Live = { rtTime?: string; track?: string; cancelled?: boolean; arrRt?: string; departed?: boolean; arrived?: boolean; unknown?: boolean; reason?: string; where?: string; endsAt?: string; busFrom?: string; busAtStart?: string; noBoarding?: boolean; noAlighting?: boolean; prelim?: boolean; arrSched?: string; arrDate?: string; landCancelled?: boolean; diverted?: boolean; gateText?: string; km?: number | null; product?: string; owner?: string };

/**
 * Följer den bokade biljetten: ny tid, spår eller gate, inställd. Tåg från Trafikverket varje
 * minut, flyg från flygplatsens tavla varannan. Bara de sista fyra timmarna före avgång.
 */
function useAnchorLive(anchor: Anchor | undefined, now: number): { live: Live | null; stale: boolean } {
  const [live, setLive] = useState<Live | null>(null);
  // Senaste lyckade och misslyckade hämtning: utan svar på fem minuter är läget gammalt.
  const [lastOk, setLastOk] = useState(0);
  const [lastFail, setLastFail] = useState(0);
  const dep = anchor ? at(anchor.date, anchor.dep) : 0;
  // Inställt vet man ofta tidigt på dagen: biljetten följs från ett dygn före avgång, inte bara de
  // sista fyra timmarna (granskningen 29 nov: ett inställt tåg stod kvar som "Gå 14:20").
  // Och tills tåget har kommit: förut släpptes det tre timmar efter avgång, så ett långt tåg
  // som stod still (535 Stockholm–Malmö, 8 dec 2026) slutade följas mitt i stoppet.
  const arrMs = anchor?.arr ? at(anchor.arrDate || anchor.date, anchor.arr) : dep;
  // Flyg med flygplatsen dit följs till landning, högst 16 timmar efter avgång.
  const end =
    anchor?.kind === 'flight' && anchor.toAirport
      ? dep + 16 * 3600_000
      : Math.max(arrMs >= dep ? arrMs : arrMs + 86_400_000, dep) + (anchor?.kind === 'train' ? LIVE_AFTER_ARRIVAL_MS : 3 * 3600_000);
  const arrivedLive = Boolean(live?.arrived);
  const watch = Boolean(anchor && !anchor.manual && dep - now < 24 * 3600_000 && now < end && !arrivedLive);
  useEffect(() => {
    if (!anchor || !watch) return;
    let active = true;
    async function load() {
      if (!anchor) return;
      try {
        if (anchor.kind === 'train') {
          const res = await fetch(`/api/trafik?action=train&number=${encodeURIComponent(anchor.number)}&date=${anchor.trainDate || anchor.date}`);
          if (!res.ok) {
            if (active) setLastFail(Date.now());
            return;
          }
          const data = await res.json();
          const next = trainLive(Array.isArray(data.stops) ? data.stops : [], anchor.from, anchor.to);
          if (!next || !active) return;
          // Hela tågets sträcka och bolaget avgör vilken ersättning som gäller (TripClaim).
          setLive({ ...next, km: routeKm(data.stops), product: data.product || '', owner: data.operator || '' });
          setLastOk(Date.now());
        } else if (anchor.airport) {
          const res = await fetch(`/api/trafik?action=flights&airport=${anchor.airport}&direction=departures`);
          if (!res.ok) {
            if (active) setLastFail(Date.now());
            return;
          }
          const data = await res.json();
          const f = Array.isArray(data.flights)
            ? (data.flights as Flight[]).find((x) => x.flightId === anchor.number && (!anchor.scheduledAt || x.scheduledAt === anchor.scheduledAt))
            : null;
          if (active) setLastOk(Date.now());
          if (f && active) {
            const parts = [f.terminal ? `terminal ${f.terminal}` : '', f.gate ? `gate ${f.gate}` : ''].filter(Boolean);
            // gateText: "Boarding", "Sista anrop", "Gate stängd" (Swedavia GateActionSwedish).
            const dep = { rtTime: f.newTime || (f.expectedAt ? f.expectedAt.slice(11, 16) : ''), track: parts.join(', '), cancelled: f.status === 'cancelled', gateText: f.gateText || '' };
            setLive((prev) => ({ ...prev, ...dep }));
          }
          // Efter avgång: ankomsttavlan dit, så att kortet kan säga när flyget landar.
          if (anchor.toAirport && Date.now() >= at(anchor.date, anchor.dep) - 30 * 60_000) {
            const arrRes = await fetch(`/api/trafik?action=flights&airport=${anchor.toAirport}&direction=arrivals`);
            if (arrRes.ok) {
              const arrData = await arrRes.json();
              const g = pickArrival(Array.isArray(arrData.flights) ? arrData.flights : [], anchor.number, anchor.scheduledAt || `${anchor.date}T${anchor.dep}`);
              const land = landing(g);
              if (land && active) setLive((prev) => ({ ...prev, ...land }));
            }
          }
        }
      } catch {
        // Nästa försök om en stund.
        if (active) setLastFail(Date.now());
      }
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, anchor.kind === 'train' ? 60_000 : 120_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor?.number, anchor?.date, anchor?.from, anchor?.to, watch]);
  const stale = watch && lastFail > lastOk && now - lastOk > 5 * 60_000;
  return { live, stale };
}

/**
 * Bussar, T-bana, spårvagn och pendel i en sparad resa följs live (Nils 8 dec 2026): den närmaste
 * delen och nästa, varannan minut, från en halvtimme före avgång tills delen har kommit.
 */
function useRidesLive(trip: PlanTrip, now: number): Record<number, TrainLive | null> {
  const [lives, setLives] = useState<Record<number, TrainLive | null>>({});
  const found = useRef<Record<string, { id: string; date: string } | null>>({});
  const rides = withRidesLive(trip, lives).legs.filter((l) => l.kind === 'ride') as Ride[];
  const ms = (p: { date?: string; time: string }) => at(p.date || trip.depDate, p.time);
  const follow = ridesToFollow(rides, now, ms);
  const key = follow.map((i) => `${i}:${rides[i].from.id}:${rides[i].from.time}`).join(',');
  useEffect(() => {
    if (!key) return;
    let active = true;
    async function load() {
      for (const i of follow) {
        const r = rides[i];
        const when = `${r.from.date || trip.depDate}T${r.from.time}`;
        const k = `${r.from.id}|${when}|${r.line}`;
        try {
          let hit = found.current[k];
          if (hit === undefined) {
            const res = await fetch(`/api/trafik?action=findtrip&stopId=${encodeURIComponent(r.from.id || '')}&at=${encodeURIComponent(when)}&line=${encodeURIComponent(r.line)}`);
            if (res.status === 404) found.current[k] = null;
            else if (res.ok) found.current[k] = await res.json();
            hit = found.current[k];
          }
          if (!hit) continue;
          const res = await fetch(`/api/trafik?action=trip&id=${encodeURIComponent(hit.id)}&date=${hit.date}`);
          if (!res.ok) continue;
          const data = await res.json();
          const live = rideLiveFromTrip(Array.isArray(data.stops) ? data.stops : [], r);
          if (active && live) setLives((prev) => ({ ...prev, [i]: live }));
        } catch {
          // Nästa försök om en minut.
        }
      }
    }
    load();
    // Varannan minut: Trafiklabs bronsnivå är 100 000 anrop i månaden, och turerna delas sällan.
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 120_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return lives;
}

/**
 * En planerad resa överst, med nästa steg i fokus: när du ska gå, exakt vilken linje och åt
 * vilket håll, från vilket läge eller spår. Under resan går kortet vidare: kliv av, byt.
 */
export default function PlannedTripCard({ planned, now, onRemove, onUpdate }: Props) {
  const { t, lang } = useLang();
  const [open, setOpen] = useState(false);
  const { anchor } = planned;
  const { live, stale } = useAnchorLive(anchor, now);
  // Biljettens tid och spår följs live. Förbindelsen dit ligger kvar: en försening kan krympa.
  const anchored = anchor ? withAnchorLive(planned.trip, live) : planned.trip;
  // Övriga delar (buss, T-bana, pendel) följs också live, när resan har hållplatsernas id.
  const rideLives = useRidesLive(anchored, now);
  const trip = withRidesLive(anchored, rideLives);
  const day = dayLabel(trip.depDate, now, lang);
  const today = day === t('i dag', 'today');
  // Bil till tåget (Nils 29 nov 2026): Hämtas motor, med kö och händelser på vägen.
  const car = useCarLeave(planned, live?.rtTime || '', now);
  const [luggage, setLuggage] = useState(loadLuggage);
  useEffect(() => storeLuggage(luggage), [luggage]);

  // Framme eller inställd: resan räknas i årspasset.
  const passed = tripFromPlan(planned, trip, now);
  const passKey = passed ? JSON.stringify(passed) : '';
  useEffect(() => {
    if (passKey) savePassTrip(JSON.parse(passKey));
  }, [passKey]);

  // Långt kvar (i morgon, eller fler än tre timmar): en kompakt rad, så att Nu-vyn visar nuet.
  const [expanded, setExpanded] = useState(false);
  if (!isNear(planned, now) && !expanded) {
    // Kvällen före (juryn 29 nov 2026): när man ska gå, i grått och märkt tidtabell,
    // så att väckarklockan kan ställas. Realtiden räknas in på resdagen.
    const pre = nextStep(trip, now, { luggage });
    const carLeave = car && car.leaveMs !== null ? clock(car.leaveMs) : '';
    const leave = carLeave
      ? carLeave
      : pre.kind === 'before' && pre.walk
        ? new Date(pre.leaveAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })
        : '';
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-label={
          leave
            ? t(`Din resa ${day} till ${planned.to}. Gå klockan ${leave.replace(':', '.')}${today ? '' : ', enligt tidtabellen'}. Visa`, `Your trip ${day} to ${planned.to}. Leave at ${leave}${today ? '' : ', by the timetable'}. Show`)
            : t(`Din resa ${day} ${trip.dep} till ${planned.to}. Visa`, `Your trip ${day} ${trip.dep} to ${planned.to}. Show`)
        }
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: '10px',
          width: '100%',
          maxWidth: '40rem',
          minHeight: '48px',
          marginBottom: '14px',
          padding: '10px 0',
          border: 'none',
          borderTop: `1px solid ${colors.text}`,
          borderBottom: `1px solid ${colors.border}`,
          background: 'none',
          color: colors.text,
          textAlign: 'left',
          cursor: 'pointer',
        }}
      >
        <span style={label}>{day}</span>
        <span style={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 'var(--fs-4)', fontVariantNumeric: 'proportional-nums', color: leave && !today ? colors.textDim : colors.text }}>
          {leave ? `${carLeave ? t('Åk', 'Leave') : t('Gå', 'Leave')} ${leave}` : trip.dep}
        </span>
        {/* Får brytas på smal skärm: tågnumret ska aldrig klippas (ChatGPT-panelerna, fynd 10). */}
        <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.3, fontSize: 'var(--fs-2)' }}>
          {t('till', 'to')} {planned.to}
          {anchor ? ` · ${anchor.label} ${anchor.dep}` : ''}
          {leave && !today ? ` · ${t('tidtabell', 'timetable')}` : ''}
        </span>
        <span aria-hidden="true" style={{ fontSize: 'var(--fs-2)', color: colors.textDim }}>
          →
        </span>
      </button>
    );
  }

  const step = nextStep(trip, now, { luggage });
  // Ett live-följt tåg sparas längre (det kan bli timmar sent). Framme sedan en timme: kortet går undan.
  if (step.kind === 'done' && anchor?.kind === 'train' && !anchor.manual) {
    const live = trip.legs.find((l) => l.kind === 'ride' && l.anchor) as Ride | undefined;
    const date = trip.arrDate || trip.depDate;
    const arrived = Math.max(at(date, trip.arr), live?.to.rtTime ? atLive(date, trip.arr, live.to.rtTime) : 0);
    if (now > arrived + 60 * 60_000) return null;
  }
  // Flyg: en timme efter landning går kortet undan. Utan ankomsttavla som förut, en timme efter avgång.
  if (anchor?.kind === 'flight' && (step.kind === 'done' || step.kind === 'riding')) {
    const fl = trip.legs.find((l) => l.kind === 'ride' && l.anchor) as Ride | undefined;
    const date = fl?.to.date || trip.depDate;
    const landed = fl?.live?.arrived && fl.to.time ? atLive(date, fl.to.time, fl.to.rtTime) : 0;
    if (landed && now > landed + 60 * 60_000) return null;
    if (!fl?.live && now > at(anchor.date, fl?.from.rtTime || anchor.dep) + 60 * 60_000) return null;
  }
  // En vanlig resa som är framme sedan en timme går undan, även om appen stått öppen över natten
  // (loadPlannedTrip gör samma sak vid nästa start).
  if (step.kind === 'done' && (!anchor || anchor.manual)) {
    const date = trip.arrDate || trip.depDate;
    let arrived = at(date, trip.arr);
    if (arrived < at(trip.depDate, trip.dep)) arrived += 24 * 60 * 60_000;
    if (now > arrived + 60 * 60_000) return null;
  }
  const hhmm = (ms: number) =>
    new Date(ms).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
  // Nedräkning när det är under två timmar kvar, även över midnatt (nattbussen 00:05 kl 23:59).
  const soon = (n: number) => n < 120;

  const place = (name: string) => shortPlace(spotName(name, t('målet', 'your destination')));
  // Det stora: vad du ska göra härnäst. Före resan när du ska gå, under resan när du kliver av.
  let big = trip.dep;
  let sub = '';
  let hurry = false;
  if (step.kind === 'before') {
    if (!soon(step.leaveIn) && step.walk) big = `${t('Gå', 'Leave')} ${hhmm(step.leaveAt)}`;
    else if (!soon(step.departsIn)) big = step.ride.from.rtTime || step.ride.from.time;
    else if (step.walk) big = step.leaveIn <= 0 ? t('Gå nu', 'Go now') : t(`Gå om ${step.leaveIn} min`, `Leave in ${step.leaveIn} min`);
    else big = step.departsIn <= 0 ? t('Nu', 'Now') : t(`Går om ${step.departsIn} min`, `Leaves in ${step.departsIn} min`);
    if (step.walk)
      sub = t(
        `${step.walkMinutes} min promenad + ${step.margin} min marginal`,
        `${step.walkMinutes} min walk + ${step.margin} min to spare`
      );
    if (step.walk && step.leaveIn < 0) {
      hurry = true;
      // "Gå nu" och "den går om 23 min" ska inte se ut att säga emot varandra: säg varför det är bråttom.
      sub =
        step.departsIn < step.walkMinutes
          ? t(
              `Det blir tight: promenaden tar ${step.walkMinutes} min och den går om ${step.departsIn} min. Sök en ny resa om du inte hinner.`,
              `It's tight: the walk takes ${step.walkMinutes} min and it leaves in ${step.departsIn} min. Find a new trip if you can't make it.`
            )
          : t(
              `Bråttom: promenaden tar ${step.walkMinutes} min och den går om ${step.departsIn} min`,
              `Hurry: the walk takes ${step.walkMinutes} min and it leaves in ${step.departsIn} min`
            );
    }
    if (car && car.leaveMs !== null) {
      const left = Math.max(1, Math.round((car.leaveMs - now) / 60_000));
      big =
        car.stage === 'early'
          ? `${t('Åk', 'Leave')} ${clock(car.leaveMs)}`
          : car.stage === 'soon'
          ? t(`Åk om ${left} min`, `Leave in ${left} min`)
          : t('Åk nu', 'Leave now');
      sub = '';
      hurry = car.stage === 'late';
    }
  } else if (step.kind === 'riding' && step.ride.anchor && step.ride.mode === 'flight') {
    // Med ankomsttavlan dit: när flyget landar (för den som hämtar). Annars bara trevlig resa.
    const land = step.ride.to.time ? step.ride.to.rtTime || step.ride.to.time : '';
    if (step.ride.live?.diverted || step.ride.live?.landCancelled) {
      // Omdirigerat (testskotten 9 dec 2026): kortet sade "Inte landat än" i all evighet.
      const airline = anchor?.operator || t('flygbolaget', 'the airline');
      big = step.ride.live.diverted ? t('Omdirigerat', 'Diverted') : t('Inställt', 'Cancelled');
      sub = step.ride.live.diverted
        ? t(`Flyget landar inte i ${place(step.ride.to.name)} som planerat. Kolla med ${airline} var det landar.`, `The flight will not land at ${place(step.ride.to.name)} as planned. Check with ${airline} where it lands.`)
        : t(`Ankomsten till ${place(step.ride.to.name)} är inställd. Kolla med ${airline}.`, `The arrival at ${place(step.ride.to.name)} is cancelled. Check with ${airline}.`);
      hurry = true;
    } else if (land && step.ride.live) {
      big = t(`Landar ${land}`, `Lands ${land}`);
      const flLate = lateMinutes(step.ride.to.time, step.ride.to.rtTime);
      const left = step.offIn > 0 ? t(`om ${step.offIn} min`, `in ${step.offIn} min`) : t('snart', 'soon');
      sub = flLate > 0 ? t(`${flLate} min sent till ${place(step.ride.to.name)}, ${left}.`, `${flLate} min late to ${place(step.ride.to.name)}, ${left}.`) : capital(left) + '.';
      if (step.overdue) {
        big = t('Inte landat än', 'Not landed yet');
        sub = t(`Väntad landning ${land} har passerat, men flygplatsen har inte rapporterat landning. Vi kollar varannan minut.`, `Expected landing ${land} has passed, but the airport has not reported a landing. We check every two minutes.`);
      }
      hurry = flLate > 0 || Boolean(step.overdue);
    } else {
      big = t('Trevlig resa', 'Have a good flight');
    }
  } else if (step.kind === 'riding' && (step.unknown || step.overdue)) {
    // Stopp på banan (Nils 8 dec 2026): ingen ny tid, eller tiden har gått och tåget har inte kommit.
    // Kortet säger det, och räknar aldrig ner mot en tid som inte gäller.
    const off = place(step.ride.to.name);
    const why = step.ride.live?.reason ? `${capital(step.ride.live.reason)}. ` : '';
    const last = step.ride.live?.where && step.ride.live.where !== step.ride.to.name ? step.ride.live.where : '';
    big = step.unknown ? t('Ny tid saknas', 'No new time yet') : t('Inte framme än', 'Not there yet');
    sub = step.unknown
      ? t(
          `${why}Trafikverket har ingen ny tid till ${off} än.${last ? ` Senast passerat: ${place(last)}.` : ''} Vi kollar varje minut.`,
          `${why}Trafikverket has no new time to ${off} yet.${last ? ` Last passed: ${place(last)}.` : ''} We check every minute.`
        )
      : t(
          `${why}Tåget har inte kommit till ${off} än.${last ? ` Senast passerat: ${place(last)}.` : ''} Vi kollar varje minut.`,
          `${why}The train has not reached ${off} yet.${last ? ` Last passed: ${place(last)}.` : ''} We check every minute.`
        );
    hurry = true;
  } else if (step.kind === 'riding') {
    big = step.offIn <= 1 ? t('Kliv av nu', 'Get off now') : t(`Kliv av om ${step.offIn} min`, `Get off in ${step.offIn} min`);
    // Sen ankomst med ny tid: säg hur sen, och varför om Trafikverket vet det.
    const arrLate = step.ride.live ? lateMinutes(step.ride.to.time, step.ride.to.rtTime) : 0;
    if (arrLate > 0) {
      const why = step.ride.live?.reason ? ` ${capital(step.ride.live.reason)}.` : '';
      const prel = step.ride.live?.prelim ? t(' Tiden är preliminär.', ' The time is preliminary.') : '';
      sub = t(`${arrLate} min sent till ${place(step.ride.to.name)}.${why}${prel}`, `${arrLate} min late to ${place(step.ride.to.name)}.${why}${prel}`);
      hurry = true;
    }
  } else if (step.kind === 'change') {
    big = step.departsIn <= 0 ? t('Går nu', 'Leaving now') : t(`Går om ${step.departsIn} min`, `Leaves in ${step.departsIn} min`);
    sub = t('Byt här', 'Change here');
  } else {
    const flight = trip.legs.find((l) => l.kind === 'ride' && l.anchor && l.mode === 'flight') as Ride | undefined;
    big = flight?.live?.arrived ? t('Landat', 'Landed') : t('Framme', 'Arrived');
    // Promenaden sist är kvar: inte framme förrän den är gjord.
    const tail = trip.legs[trip.legs.length - 1];
    if (!flight?.live?.arrived && tail && tail.kind === 'walk' && trip.arr) {
      let end = at(trip.arrDate || trip.depDate, trip.arr);
      if (end < at(trip.depDate, trip.dep)) end += 24 * 60 * 60_000;
      if (now < end) {
        big = t(`Gå till ${place(planned.to)}`, `Walk to ${place(planned.to)}`);
        sub = t(`Framme ${trip.arr}`, `Arriving ${trip.arr}`);
      }
    }
  }

  const ride = step.kind === 'done' || (step.kind === 'riding' && step.ride.anchor && step.ride.mode === 'flight') ? null : step.ride;

  // Biljetten: vad allt det här är till för, och om den är sen eller inställd.
  const anchorRide = anchor ? (trip.legs.find((l) => l.kind === 'ride' && l.anchor) as Ride | undefined) : undefined;
  const onAnchor = Boolean(anchorRide && step.kind !== 'done' && step.ride === anchorRide);
  const anchorTrack = anchorRide?.from.track
    ? anchorRide.mode === 'flight'
      ? anchorRide.from.track
      : trackText('train', anchorRide.from.track, t)
    : '';
  const late = anchorRide ? lateMinutes(anchorRide.from.time, anchorRide.from.rtTime) : 0;
  const anchorFor =
    anchor && anchorRide && !onAnchor && step.kind !== 'done'
      ? t(
          `för att hinna ${anchor.label}${anchorTrack ? `, ${anchorTrack}` : ''}, ${anchorRide.from.rtTime || anchorRide.from.time}`,
          `to make ${anchor.label}${anchorTrack ? `, ${anchorTrack}` : ''}, ${anchorRide.from.rtTime || anchorRide.from.time}`
        )
      : '';
  // Biljetten är inställd: kortet säger det stort och ger ingen gåtid, ankomst eller reserv.
  const anchorCancelled = Boolean(anchor && anchorRide?.cancelled);
  if (anchorCancelled) {
    big = t('Inställt', 'Cancelled');
    sub = '';
    hurry = false;
  }
  const startAlt =
    !anchorCancelled && planned.startAlt && step.kind === 'before' && step.walk && at(trip.depDate, planned.startAlt.dep) > now ? planned.startAlt : null;
  const backup = !anchorCancelled && planned.backup && step.kind === 'before' && at(trip.depDate, planned.backup.dep) > now ? planned.backup : null;
  const later = step.kind === 'done' ? [] : step.later;
  const time = (p: { time: string; rtTime: string }) => p.rtTime || p.time;
  const trackOf = (l: Ride, p: { track: string }) => (p.track ? capital(trackText(l.mode, p.track, t)) : '');
  const line = (l: Ride) => {
    const name = lineLabel(rideLabel({ ...l, agency: '' }), lang);
    // Hårt bindestreck så att "T-bana" inte bryts.
    return lang === 'sv' ? name.replace(/^Tunnelbana\b/, 'T‑bana') : name;
  };
  // Bredvid linjerutan står numret redan: "Buss mot Fruängen".
  const kind = (l: Ride) => line(l).replace(/\s+\S+$/, '') || line(l);
  const toward = (l: Ride) => (l.direction ? ` ${t('mot', 'to')} ${place(l.direction)}` : '');
  const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px' };

  // Störningar som simuleringen hittade (scripts/simulera, 8 dec 2026). Lagt sist, så att de vinner
  // över den vanliga nedräkningen. Allt bygger på biljettens live-läge från Trafikverket.
  const al = anchorRide?.live;
  if (anchor && anchorRide && al && !anchorCancelled && !al.arrived) {
    const why = al.reason ? ` ${capital(al.reason)}.` : '';
    const off = place(anchorRide.to.name);
    if (al.noBoarding) {
      // Tåget stannar men tar inte upp resenärer här (Trafikverket "Påstigning ej tillåten").
      big = t('Du får inte kliva på här', "You can't board here");
      sub = t(
        `${anchor.label} stannar i ${place(anchorRide.from.name)}, men påstigning är inte tillåten.${why} Fråga trafikbolaget eller sök en annan resa.`,
        `${anchor.label} stops at ${place(anchorRide.from.name)}, but boarding is not allowed.${why} Ask the operator or find another trip.`
      );
      hurry = true;
    } else if (al.busAtStart) {
      // Ersättningsbuss redan från påstigningen: leta efter bussen, inte spåret.
      const vehicle = al.busAtStart === 'taxi' ? t('Taxi', 'A taxi') : t('Buss', 'A bus');
      sub = t(
        `${vehicle} går i stället för tåget från ${place(anchorRide.from.name)}. Gå till ersättningstrafikens hållplats, inte till spåret.${why}`,
        `${vehicle} replaces the train from ${place(anchorRide.from.name)}. Go to the replacement stop, not the platform.${why}`
      );
      hurry = true;
    } else if (al.noAlighting) {
      sub = t(
        `${anchor.label} stannar i ${off}, men avstigning är inte tillåten.${why} Fråga personalen var du ska kliva av.`,
        `${anchor.label} stops at ${off}, but you can't get off there.${why} Ask the staff where to get off.`
      );
      hurry = true;
    } else if (al.endsAt) {
      // Kortad resa: tåget vänder före avstigningen.
      if (al.departed) {
        big = t(`Kliv av i ${place(al.endsAt)}`, `Get off at ${place(al.endsAt)}`);
        sub = t(
          `Tåget slutar där, ${off} är inställt.${why} Fråga personalen hur du kommer vidare.`,
          `The train ends there, ${off} is cancelled.${why} Ask the staff how to continue.`
        );
      } else {
        sub = t(`Tåget går bara till ${place(al.endsAt)}, ${off} är inställt.${why}`, `The train only runs to ${place(al.endsAt)}, ${off} is cancelled.${why}`);
      }
      hurry = true;
    } else if (al.busFrom) {
      // Ersättningsbuss: bytet görs på stationen före.
      if (al.departed) big = t(`Byt till buss i ${place(al.busFrom)}`, `Change to a bus at ${place(al.busFrom)}`);
      sub = t(
        `Buss ersätter tåget efter ${place(al.busFrom)}.${why} Tiden till ${off} kan ändras.`,
        `A bus replaces the train after ${place(al.busFrom)}.${why} The time to ${off} may change.`
      );
      hurry = true;
    } else if (step.kind === 'before' && step.unknown) {
      // "Invänta tid" redan vid påstigningen: gå ändå, tåget kan få en tid när som helst.
      sub = t(
        `${anchor.label} är försenat och ny tid saknas.${why} Var på ${place(anchorRide.from.name)} i tid ändå.`,
        `${anchor.label} is delayed with no new time yet.${why} Be at ${place(anchorRide.from.name)} on time anyway.`
      );
      hurry = true;
    } else if (step.kind === 'riding' && step.notLeft && anchor.kind === 'train') {
      big = t('Har inte gått än', 'Not left yet');
      sub = t(
        `${anchor.label} har inte lämnat ${place(anchorRide.from.name)} än.${why}${step.unknown ? ' Ny tid saknas.' : ''} Vi kollar varje minut.`,
        `${anchor.label} has not left ${place(anchorRide.from.name)} yet.${why}${step.unknown ? ' No new time yet.' : ''} We check every minute.`
      );
      hurry = true;
    }
  }
  // Buss, T-bana eller pendel i resan som följs live (inte biljetten, den har sina egna rader ovan).
  const cur = step.kind === 'done' ? null : step.ride;
  // En inställd del längre fram (även utan live, ResRobot sätter den vid sökningen): säg det direkt.
  const ahead = cur ? trip.legs.slice(trip.legs.indexOf(cur)) : [];
  const offRide = ahead.find((l) => l.kind === 'ride' && (l as Ride).cancelled && l !== anchorRide) as Ride | undefined;
  if (offRide && !anchorCancelled) {
    const what = `${line(offRide)} ${time(offRide.from)}`;
    if (offRide === cur) big = t('Inställd', 'Cancelled');
    const note = t(`${what} från ${place(offRide.from.name)} är inställd. Sök en ny resa.`, `${what} from ${place(offRide.from.name)} is cancelled. Find a new trip.`);
    sub = offRide === cur || !sub ? note : `${sub} ${note}`;
    hurry = true;
  }
  if (cur && cur !== anchorRide && cur.live && !anchorCancelled) {
    if (cur.cancelled) {
      // Sagt ovan.
    } else if (step.kind !== 'riding') {
      const depLate = lateMinutes(cur.from.time, cur.from.rtTime);
      // Trafikbolagets störningstext på turen ("Omledning via …"), testskotten 9 dec 2026.
      const curWhy = cur.live.reason ? ` ${capital(cur.live.reason)}.` : '';
      if (depLate >= 2) {
        const note = t(`${line(cur)} går ${depLate} min sent, ${cur.from.rtTime}.${curWhy}`, `${line(cur)} is ${depLate} min late, ${cur.from.rtTime}.${curWhy}`);
        sub = sub ? `${sub} ${note}` : note;
      } else if (curWhy) {
        sub = sub ? `${sub}${curWhy}` : curWhy.trim();
      }
    }
    // Nästa del hinns inte med förseningen.
    const after = trip.legs.slice(trip.legs.indexOf(cur) + 1);
    const nxt = after.find((l) => l.kind === 'ride') as Ride | undefined;
    if (nxt && !cur.cancelled && cur.to.rtTime) {
      const date = cur.to.date || trip.depDate;
      // Bara promenaden mellan delarna, inte den sista hem (buggpanelen 21 dec 2026).
      const walk = after.slice(0, after.indexOf(nxt)).reduce((n, l) => n + (l.kind === 'walk' ? l.minutes || 0 : 0), 0);
      if (atLive(date, cur.to.time, cur.to.rtTime) + walk * 60_000 > atLive(nxt.from.date || date, nxt.from.time, nxt.from.rtTime)) {
        const miss = t(`Du hinner inte ${line(nxt)} ${time(nxt.from)} med förseningen. Ta nästa från ${place(nxt.from.name)}.`, `You won't make ${line(nxt)} at ${time(nxt.from)} with the delay. Take the next one from ${place(nxt.from.name)}.`);
        sub = sub ? `${sub} ${miss}` : miss;
        hurry = true;
      }
    }
  }
  // Sista delens nya ankomst, när den följs live och resan slutar med den (ingen promenad efter).
  const lastLeg = trip.legs[trip.legs.length - 1];
  const lastRideRt = lastLeg && lastLeg.kind === 'ride' && lastLeg.live ? lastLeg.to.rtTime : '';
  // Ankomsttiden gäller inte: ingen ny tid, kortad resa, buss på vägen eller inte avgått.
  const arrNote =
    anchor && anchorRide && al && !anchorCancelled && !al.arrived && step.kind !== 'done'
      ? al.endsAt
        ? t('inställt', 'cancelled')
        : al.unknown || al.busFrom || (step.kind === 'riding' && (step.notLeft || step.unknown))
        ? t('ny tid saknas', 'no new time')
        : ''
      : '';
  // Förseningen äter upp bytet efter biljetten: säg att nästa del inte hinns.
  const afterAnchor = anchorRide ? trip.legs.slice(trip.legs.indexOf(anchorRide) + 1) : [];
  const nextRide = afterAnchor.find((l) => l.kind === 'ride') as Ride | undefined;
  if (anchorRide && nextRide && !anchorCancelled && (anchorRide.to.rtTime || anchorRide.live?.unknown) && step.kind !== 'done' && !(step.kind === 'change' && step.ride === nextRide)) {
    const date = anchorRide.to.date || trip.depDate;
    const walk = afterAnchor.slice(0, afterAnchor.indexOf(nextRide)).reduce((n, l) => n + (l.kind === 'walk' ? l.minutes || 0 : 0), 0);
    const ready = anchorRide.to.rtTime ? atLive(date, anchorRide.to.time, anchorRide.to.rtTime) + walk * 60_000 : Infinity;
    const leaves = at(nextRide.from.date || date, time(nextRide.from));
    if (ready > leaves) {
      const miss = anchorRide.live?.unknown
        ? t(`Hinner du ${line(nextRide)} ${time(nextRide.from)}? Det vet vi inte förrän tåget har en ny tid.`, `Will you make ${line(nextRide)} at ${time(nextRide.from)}? We won't know until the train has a new time.`)
        : t(`Du hinner inte ${line(nextRide)} ${time(nextRide.from)} med förseningen. Ta nästa från ${place(nextRide.from.name)}.`, `You won't make ${line(nextRide)} at ${time(nextRide.from)} with the delay. Take the next one from ${place(nextRide.from.name)}.`);
      sub = sub ? `${sub} ${miss}` : miss;
      hurry = true;
    }
  }
  // Boarding, sista anrop eller gate stängd medan du är på väg (testskotten 9 dec 2026).
  const gateText = anchorRide?.live?.gateText || live?.gateText || '';
  if (anchor?.kind === 'flight' && gateText && !anchorCancelled && step.kind !== 'done' && !(step.kind === 'riding' && step.ride === anchorRide)) {
    const gate = /gate\s+(\S+)/i.exec(anchorRide?.from.track || '')?.[1] || '';
    const closed = /stängd|closed/i.test(gateText);
    const note = closed
      ? t(`Gate${gate ? ` ${gate}` : ''} är stängd. Kontakta ${anchor.operator || 'flygbolaget'} direkt.`, `Gate${gate ? ` ${gate}` : ''} is closed. Contact ${anchor.operator || 'the airline'} now.`)
      : t(`${capital(gateText)}${gate ? ` vid gate ${gate}` : ''}.`, `${capital(gateText)}${gate ? ` at gate ${gate}` : ''}.`);
    sub = sub ? `${note} ${sub}` : note;
    if (closed) big = t('Gate stängd', 'Gate closed');
    if (closed || /boarding|sista anrop|final call/i.test(gateText)) hurry = true;
  }
  // Flygtavlan svarar inte: säg det före avgång, så att ingen litar på en gammal tid eller gate.
  if (anchor?.kind === 'flight' && stale && !anchorCancelled && step.kind !== 'done' && !(step.kind === 'riding' && step.ride === anchorRide)) {
    const note = t('Vi når inte flygplatsen just nu, så tiden är biljettens. Kolla skärmarna på plats.', "We can't reach the airport right now, so this is the ticket time. Check the screens there.");
    sub = sub ? `${sub} ${note}` : note;
  }
  // Trafikverket svarar inte: säg att tiden är tidtabellens, och säg aldrig säkert "Framme".
  if (anchor?.kind === 'train' && stale && !anchorCancelled && !anchorRide?.live?.arrived) {
    const note = t('Vi når inte Trafikverket just nu, så tiden är tidtabellens.', "We can't reach Trafikverket right now, so this is the timetable.");
    if (step.kind === 'done') {
      big = t('Bör vara framme', 'Should be there');
      sub = t('Vi når inte Trafikverket just nu och vet inte om tåget har kommit.', "We can't reach Trafikverket right now and don't know if the train has arrived.");
    } else {
      // Även före avgång (testskotten 9 dec 2026): spår och tid kan ha ändrats utan att vi vet det.
      sub = sub ? `${sub} ${note}` : note;
    }
  }

  return (
    <section
      // Samma rosa kort som Nästa avgång: ett stort nästa steg, resten under strecket.
      className="invert hero-card"
      aria-label={t(`Min resa till ${planned.to}`, `My trip to ${planned.to}`)}
      // Proportionella siffror: tabulära ger glapp runt kolon och bindestreck ("08 : 55", "T - bana").
      style={{ marginBottom: '18px', padding: '14px 18px 16px', maxWidth: '40rem', fontVariantNumeric: 'proportional-nums' }}
    >
      <div style={{ ...row, gap: '12px' }}>
        <span style={{ ...label, fontStretch: '100%', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {t('Till', 'To')} {planned.to}
          {today ? '' : ` · ${day}`}
        </span>
        <span style={label}>
          {anchorCancelled && anchor
            ? `${anchor.label} · ${anchor.dep}`
            : anchor?.kind === 'flight' && anchorRide?.live?.diverted && !anchorRide.live.arrived
            ? t('Omdirigerat', 'Diverted')
            : anchor?.kind === 'flight' && anchorRide?.live && anchorRide.to.time && (step.kind === 'riding' || step.kind === 'done')
            ? `${anchorRide.live.arrived ? t('Landade', 'Landed') : t('Landar', 'Lands')} ${anchorRide.to.rtTime || anchorRide.to.time}`
            : anchor?.kind === 'flight'
            ? `${t('Flyget', 'Flight')} ${anchorRide?.from.rtTime || anchor.dep}`
            : arrNote
            ? t('Ankomst okänd', 'Arrival unknown')
            : `${t('Framme', 'Arrive')} ${anchorRide?.to.rtTime || lastRideRt || trip.arr}`}
        </span>
      </div>

      <div
        style={{
          marginTop: '6px',
          fontFamily: fonts.display,
          fontSize: 'var(--fs-6)',
          fontStretch: 'var(--stretch-head)',
          fontWeight: 800,
          // Proportionella siffror: fast bredd ger luft runt kolonet i den här storleken.
          fontVariantNumeric: 'proportional-nums',
          lineHeight: 1,
          letterSpacing: '-0.015em',
        }}
      >
        {big}
      </div>
      {anchorCancelled ? null : <JourneyLine trip={trip} now={now} />}
      {anchorFor && !anchorCancelled ? <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-3)', fontWeight: 700, lineHeight: 1.3 }}>{anchorFor}</p> : null}
      {car && step.kind === 'before' && anchor && !anchorCancelled ? (
        <CarDetails car={car} station={anchor.from} margin={anchor.margin} onChange={() => onUpdate?.(resetAccess(planned))} />
      ) : null}
      {onUpdate && step.kind === 'before' && needsAccess(planned) && !anchorCancelled ? <AccessQuestion planned={planned} onUpdate={onUpdate} /> : null}
      {onUpdate && planned.access?.kind === 'transit' && step.kind === 'before' && !anchorCancelled ? (
        <button type="button" onClick={() => onUpdate(resetAccess(planned))} style={{ minHeight: '44px', padding: 0, border: 'none', background: 'none', color: colors.text, fontSize: 'var(--fs-2)', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>
          {t('Ändra hur du tar dig dit', 'Change how you get there')}
        </button>
      ) : null}
      {sub ? (
        <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-2)', color: hurry ? colors.amber : colors.textDim, fontWeight: hurry ? 700 : 400 }}>{sub}</p>
      ) : null}
      {anchor && anchorRide?.cancelled ? (
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', color: colors.amber, fontWeight: 700 }}>
          {t(
            `${anchor.label} är inställt. Kolla med ${anchor.kind === 'flight' ? 'flygbolaget' : 'tågbolaget'} vilken avgång du får ta i stället.`,
            `${anchor.label} is cancelled. Check with the ${anchor.kind === 'flight' ? 'airline' : 'train company'} which departure to take instead.`
          )}
        </p>
      ) : null}
      {anchor && anchorCancelled && anchor.kind === 'train' ? (
        <CarInstead stopId="" fromName={anchor.from} destination={anchor.to} />
      ) : null}
      {!anchorCancelled && anchor && late > 0 && step.kind !== 'done' && !(onAnchor && step.kind === 'riding') ? (
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', color: colors.amber, fontWeight: 700 }}>
          {onAnchor
            ? t(`${anchor.label} är ${late} min sent.`, `${anchor.label} is ${late} min late.`)
            : t(
                `${anchor.label} är ${late} min sent. Håll tiden ändå: förseningar kan krympa.`,
                `${anchor.label} is ${late} min late. Keep to the plan anyway: delays can shrink.`
              )}
        </p>
      ) : null}
      {startAlt ? (
        // Lång promenad, men bussen från närmaste hållplats hinner samma resa.
        <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-2)' }}>
          {t('Eller', 'Or')} <strong>{line({ ...startAlt, kind: 'ride', from: { name: startAlt.from, time: startAlt.dep, rtTime: '', track: '' }, to: { name: '', time: '', rtTime: '', track: '' }, minutes: 0, cancelled: false } as Ride)}</strong>
          {startAlt.direction ? ` ${t('mot', 'to')} ${place(startAlt.direction)}` : ''} {t('från', 'from')} {place(startAlt.from)} {startAlt.dep}
          {startAlt.walk ? t(`, ${startAlt.walk} min att gå dit`, `, ${startAlt.walk} min walk there`) : ''}
        </p>
      ) : null}
      {backup ? (
        <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
          {t(`Missar du den här, ta ${backup.line} ${backup.dep} från ${backup.from}.`, `If you miss it, take ${backup.line} at ${backup.dep} from ${backup.from}.`)}
        </p>
      ) : null}

      {ride ? (
        // Exakt vad du kliver på härnäst: linjen som på tavlan, åt vilket håll, läge eller spår.
        <div style={{ marginTop: '14px', paddingTop: '10px', borderTop: `1px solid ${colors.text}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <LineBadge leg={ride} large />
            <strong style={{ fontSize: 'var(--fs-4)', lineHeight: 1.25, textDecoration: ride.cancelled ? 'line-through' : 'none' }}>
              <span className="sr-only">{line(ride)} </span>
              <span aria-hidden="true">{kind(ride)}</span>
              {toward(ride)}
            </strong>
          </div>
          {step.kind === 'before' && step.walk ? (
            // Först promenaden, så att det syns var du kliver på (och att det inte är en buss dit).
            <div style={{ ...row, marginTop: '8px', fontSize: 'var(--fs-2)', color: colors.textDim }}>
              <span style={{ minWidth: 0 }}>
                {t('Gå till', 'Walk to')} {place(ride.from.name)}
              </span>
              <span>{step.walkMinutes} min</span>
            </div>
          ) : null}
          {ride.cancelled ? <p style={{ margin: '4px 0 0', color: colors.amber, fontWeight: 700, fontSize: 'var(--fs-2)' }}>{t('Inställd', 'Cancelled')}</p> : null}
          {step.kind !== 'riding' ? (
            <div style={{ ...row, marginTop: '8px', fontSize: 'var(--fs-3)' }}>
              <span style={{ minWidth: 0 }}>
                {place(ride.from.name)}
                {ride.from.track ? ` · ${trackOf(ride, ride.from)}` : ''}
              </span>
              <strong style={{ fontFamily: fonts.display, fontSize: 'var(--fs-4)' }}>{time(ride.from)}</strong>
            </div>
          ) : null}
          <div style={{ ...row, marginTop: '4px', fontSize: step.kind === 'riding' ? 'var(--fs-3)' : 'var(--fs-2)', color: step.kind === 'riding' ? colors.text : colors.textDim }}>
            <span style={{ minWidth: 0 }}>
              {t('Kliv av', 'Get off at')} {place(ride.to.name)}
              {ride.to.track ? ` · ${trackOf(ride, ride.to)}` : ''}
            </span>
            {arrNote && ride === anchorRide ? (
              <span style={{ fontWeight: 700, color: colors.amber, whiteSpace: 'nowrap' }}>
                <s style={{ fontWeight: 400, color: colors.textDim }}>{time(ride.to)}</s> {arrNote}
              </span>
            ) : (
              <span style={{ fontWeight: step.kind === 'riding' ? 700 : 400 }}>{time(ride.to)}</span>
            )}
          </div>
          {/* Före resan: hur sent tåget brukar vara framme. Ombord gäller den riktiga tiden. */}
          {step.kind !== 'riding' && !ride.cancelled && !open ? <ArrivalStats numbers={legTrainNumbers(ride)} station={ride.to.name} time={ride.to.time} /> : null}
        </div>
      ) : null}

      {later.length > 0 ? (
        // Resten av resan som en tidslinje: varje del med start- och sluttid.
        <ol style={{ listStyle: 'none', margin: '12px 0 0 2px', padding: '0 0 0 12px', borderLeft: `2px solid ${colors.borderStrong}` }}>
          {later.map((l, i) => (
            <li key={i} style={{ padding: i === 0 ? '0 0 8px' : '8px 0', fontSize: 'var(--fs-2)', lineHeight: 1.4 }}>
              <span style={{ display: 'block' }}>
                <strong>{line(l)}</strong>
                {toward(l)}
                {l.from.track ? (
                  <>
                    {' '}· <strong>{trackOf(l, l.from)}</strong>
                  </>
                ) : null}
              </span>
              <span style={{ display: 'block', color: colors.textDim }}>
                {time(l.from)} {place(l.from.name)} – {time(l.to)} {place(l.to.name)}
              </span>
            </li>
          ))}
        </ol>
      ) : null}

      <TripClaim planned={planned} trip={trip} />

      <div style={{ ...row, alignItems: 'center', flexWrap: 'wrap', marginTop: '12px', marginBottom: '-10px' }}>
        {step.kind === 'before' && step.walk ? (
          // Bagage: lugnare takt och mer marginal innan du ska gå. Sparas i webbläsaren.
          <button type="button" aria-pressed={luggage} onClick={() => setLuggage(!luggage)} style={chip(luggage)}>
            {luggage ? t('✓ Bagage, extra tid', '✓ Luggage, extra time') : t('+ Bagage, extra tid', '+ Luggage, extra time')}
          </button>
        ) : (
          <span style={{ fontSize: 'var(--fs-2)', color: colors.textDim }}>
            {trip.changes === 0 ? t('Inga byten', 'Direct') : trip.changes === 1 ? t('1 byte', '1 change') : t(`${trip.changes} byten`, `${trip.changes} changes`)}
          </span>
        )}
        <span style={{ display: 'flex', marginLeft: 'auto' }}>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={textButton}>
            {open ? t('Dölj resan', 'Hide trip') : t('Hela resan', 'Whole trip')}
          </button>
          <button type="button" onClick={onRemove} style={textButton}>
            {t('Ta bort', 'Remove')}
            <span className="sr-only"> {t('resan', 'the trip')}</span>
          </button>
        </span>
      </div>

      {open ? (
        <>
          <ol style={{ listStyle: 'none', margin: '14px 0 0', padding: 0 }}>
            {trip.legs.map((l, i) => (
              <LegRow key={i} leg={l} />
            ))}
          </ol>
          <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
            {t('från', 'from')} {planned.from}
          </p>
        </>
      ) : null}
      <p style={{ margin: '14px 0 0', fontSize: 'var(--fs-1)', color: colors.textDim }}>
        {anchor && !anchor.manual
          ? t(
              `${anchor.label} följs live. Övriga tider är från när du sparade resan, så kolla under Avgångar innan du går.`,
              `${anchor.label} is tracked live. Other times are from when you saved the trip, so check Departures before you leave.`
            )
          : t(
              'Tiderna är från när du sparade resan. Kolla avgångarna under Avgångar innan du går.',
              'Times are from when you saved the trip. Check the board under Departures before you leave.'
            )}
      </p>
    </section>
  );
}

/**
 * Kortare namn i kortet: "Mörby centrum T-bana" → "Mörby centrum", "Stockholm Centralstation" →
 * "Stockholm C". Linjen säger redan att det är T-bana.
 */
export function shortPlace(name: string): string {
  return name
    .replace(/\s+T-bana$/i, '')
    .replace(/\s+\(T-bana\)$/i, '')
    .replace(/\bCentralstation\b/, 'C')
    .trim();
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const chip = (on: boolean): React.CSSProperties => ({
  minHeight: '44px',
  padding: '0 10px',
  border: `1px solid ${on ? colors.text : colors.borderStrong}`,
  background: 'none',
  color: colors.text,
  fontSize: 'var(--fs-2)',
  fontWeight: 700,
  cursor: 'pointer',
});

const label: React.CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontStretch: 'var(--stretch-wide)',
  fontSize: 'var(--fs-1)',
  fontWeight: 700,
  letterSpacing: '0.01em',
  color: colors.textDim,
  whiteSpace: 'nowrap',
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

/**
 * Resans tidslinje (Vägen till 10 del 2, idé 5): strecket under det stora beskedet är hela resan.
 * En markering där varje åk börjar och en vid målet, fyllt fram till nu. Samma spår och fyllning
 * som tidslinjen i Nästa-kortet. Bara en bild; beskedet och raderna säger allt i text.
 */
function JourneyLine({ trip, now }: { trip: { depDate: string; legs: PlanLeg[] }; now: number }) {
  const line = journeyLine(trip, now);
  if (!line) return null;
  return (
    <div aria-hidden="true" className="journey-line">
      <span className="timeline-fill" style={{ width: `${(line.fill * 100).toFixed(2)}%` }} />
      {line.marks.map((m, i) => (
        <span
          key={i}
          className={m.kind === 'end' ? 'journey-mark journey-mark-end' : `journey-mark${line.fill >= m.at ? ' journey-mark-passed' : ''}`}
          style={{ left: `${(m.at * 100).toFixed(2)}%` }}
        />
      ))}
    </div>
  );
}
