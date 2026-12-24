import React, { useEffect, useState } from 'react';
import ClaimBox, { useStoredClaim } from './ClaimBox';
import { rideLabel } from './JourneyPlan';
import { compensationLink, flightCompensationLink } from '../lib/compensation';
import { isLongRoute, SHORT_ROUTE_KM } from '../lib/compensationRule.mjs';
import { flightClaim, flightRights, transitClaim, type Claim, type FlightRights } from '../lib/claims.mjs';
import { dropEstimatedClaim, loadAirportSpots, saveClaim } from '../lib/claimStore';
import { useLang } from '../lib/i18n';
import type { PlanLeg, PlannedTrip, PlanTrip } from '../lib/plannedTrip';
import { lateMinutes } from '../lib/ticket.mjs';

type Ride = Extract<PlanLeg, { kind: 'ride' }>;
const short = (name: string) => name.replace(/\s+\(?T-bana\)?$/i, '').replace(/\bCentralstation\b/, 'C').trim();

/** Kravets id: samma för ett tåg vare sig det sparats som Mitt tåg eller som biljett. */
export const trainClaimId = (number: string, date: string) => `tag|${number}|${date}`;
export const flightClaimId = (flightId: string, scheduledAt: string) => `flyg|${flightId}|${scheduledAt}`;

/** Biljettens krav har ett eget id, så att listan i Min resa inte visar det en gång till. */
export function plannedClaimId(p: PlannedTrip): string {
  const a = p.anchor;
  if (!a || a.manual) return '';
  return a.kind === 'train' ? trainClaimId(a.number, a.trainDate || a.date) : flightClaimId(a.number, a.scheduledAt || `${a.date}T${a.dep}`);
}

/** Delens krav: rätt regel för sträckan, och bara när delen gått och är (eller väntas bli) sen fram. */
export function rideClaim(ride: Ride, planned: PlannedTrip, tripDate: string): Claim | null {
  const live = ride.live;
  const isAnchor = Boolean(ride.anchor && planned.anchor);
  // Inställt räknas bara för biljetten: en inställd buss med en ny om tio minuter ger inget.
  const cancelled = Boolean(isAnchor && ride.cancelled);
  if (ride.mode === 'flight' || !live || (!cancelled && (!live.departed || live.unknown || live.endsAt))) return null;
  const train = ride.mode === 'train' || ride.mode === 'commuter';
  const km = live.km ?? null;
  // Fjärrbussar har egna EU-regler utan pengar för en sen ankomst.
  if (!train && km !== null && km >= SHORT_ROUTE_KM) return null;
  const who = [live.owner, ride.operator, ride.agency, live.product, ride.line];
  const link = compensationLink(...who);
  const date = ride.from.date || tripDate;
  return transitClaim({
    id: isAnchor ? plannedClaimId(planned) : `tur|${ride.line}|${date}|${ride.from.time}`,
    date,
    what: isAnchor && live.product ? `${live.product} ${planned.anchor!.number}` : rideLabel(ride),
    from: short(ride.from.name),
    to: short(ride.to.name),
    sched: ride.to.time,
    actual: live.arrived ? ride.to.rtTime || ride.to.time : '',
    late: lateMinutes(ride.to.time, ride.to.rtTime),
    cancelled,
    estimated: !live.arrived,
    long: train && isLongRoute({ km, product: `${live.product || ''} ${ride.line}`, operator: `${live.owner || ''} ${ride.operator || ''}` }),
    reason: live.reason,
    company: link.name,
    url: link.url,
  });
}

/** Flygets rättigheter, när avståndet mellan flygplatserna har hämtats. `on`: hämta bara när det behövs. */
export function useFlightRights(from: string | undefined, to: string | undefined, on: boolean): FlightRights | null {
  const [rights, setRights] = useState<FlightRights | null>(null);
  useEffect(() => {
    if (!on || !from) return;
    let active = true;
    loadAirportSpots().then((spots) => active && setRights(flightRights(spots[from], to ? spots[to] : null)));
    return () => {
      active = false;
    };
  }, [from, to, on]);
  return on ? rights : null;
}

/** Mat och dryck medan man väntar: gäller från två till fyra timmar beroende på avståndet. */
export function FlightCare() {
  const { t } = useLang();
  return (
    <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-2)' }}>
      {t('Flygbolaget ska bjuda på mat och dryck medan du väntar. Betalar du själv, spara kvittot.', 'The airline must provide food and drinks while you wait. If you pay yourself, keep the receipt.')}
    </p>
  );
}

/** Ersättning på en planerad resa: biljetten eller den del som blev senast. Sparas till listan i Min resa. */
export default function TripClaim({ planned, trip }: { planned: PlannedTrip; trip: PlanTrip }) {
  const { t } = useLang();
  const rides = trip.legs.filter((l) => l.kind === 'ride') as Ride[];
  const anchor = planned.anchor && !planned.anchor.manual ? planned.anchor : undefined;
  const flight = anchor?.kind === 'flight' ? rides.find((r) => r.anchor) : undefined;
  const depLate = flight ? lateMinutes(flight.from.time, flight.from.rtTime) : 0;
  const landed = Boolean(flight?.live?.arrived);
  const arrLate = flight && landed ? lateMinutes(flight.to.time, flight.to.rtTime) : 0;
  const flightOff = Boolean(flight?.cancelled || flight?.live?.landCancelled);
  const rights = useFlightRights(anchor?.airport, anchor?.toAirport, Boolean(flight && (flightOff || depLate >= 120 || arrLate >= 120)));

  let claim: Claim | null = null;
  if (flight && anchor) {
    const link = flightCompensationLink(anchor.number, flightOff);
    claim = flightClaim({
      id: plannedClaimId(planned),
      date: anchor.date,
      what: anchor.number,
      from: anchor.from,
      to: anchor.to,
      sched: landed ? flight.to.time : flight.from.time,
      actual: landed ? flight.to.rtTime || flight.to.time : flight.from.rtTime || '',
      late: landed ? arrLate : depLate,
      cancelled: flightOff,
      estimated: !flight.live?.departed,
      atArrival: landed,
      rights,
      company: link.name,
      url: link.url,
    });
  }
  // Med flera sena delar visas den som ger mest.
  const transit = rides.map((r) => rideClaim(r, planned, trip.depDate)).filter((c): c is Claim => Boolean(c));
  if (!claim)
    claim = transit.sort((a, b) => Number(b.cancelled) - Number(a.cancelled) || (b.kind === 'transit' && a.kind === 'transit' ? b.share - a.share : 0) || b.late - a.late)[0] || null;

  const id = plannedClaimId(planned);
  const ticketArrived = rides.some((r) => r.anchor && r.live?.arrived);
  const key = claim ? JSON.stringify(claim) : '';
  useEffect(() => {
    if (key) saveClaim(JSON.parse(key));
    // Tåget tog igen förseningen.
    else if (id && ticketArrived) dropEstimatedClaim(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, id, ticketArrived]);

  const stored = useStoredClaim(flight && !claim && !landed && !depLate ? id : '');
  const shown = claim || stored;
  const care = Boolean(rights && !landed && !flightOff && depLate >= rights.care && !flight?.live?.departed);
  if (!shown && !care) return null;
  return (
    <>
      {care ? <FlightCare /> : null}
      {shown ? <ClaimBox claim={shown} /> : null}
      {claim?.kind === 'transit' && rides.length > 1 && !claim.cancelled ? (
        <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)' }}>
          {t('Missade du ett byte på samma biljett räknas förseningen dit du skulle.', 'If you missed a connection on the same ticket, the delay to your destination counts.')}
        </p>
      ) : null}
    </>
  );
}
