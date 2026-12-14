import React, { useEffect, useState } from 'react';
import type { Departure } from '../lib/types';
import { useLang, lineLabel } from '../lib/i18n';
import { stockholmDay, stockholmHour, stockholmMinute } from '../lib/sweTime.mjs';
import { boardUrl } from '../lib/prefetch';
import { parseLocal } from '../lib/lineFormat';
import { colors } from './styles';

/**
 * Natten har ett svar (Vägen till 10, idé 8): när sista avgången har gått säger tavlan när
 * den första går i morgon, i stället för en tom tavla. Ett enda anrop, bara när tavlan är tom på natten.
 */
export default function NightAnswer({ stopId, stopName, now }: { stopId: string; stopName: string; now: number }) {
  const { lang, t } = useLang();
  const [first, setFirst] = useState<Departure | null | undefined>(undefined);
  const hour = stockholmHour(now);
  // Efter kvällens sista: tidtabellen från 04:00, i dag om det redan är efter midnatt.
  const day = stockholmDay(hour >= 12 ? now + 24 * 3600_000 : now);
  // Dagtid (landsbygden, inget på sex timmar): leta från då, inte från 04:00, som gav en buss
  // som redan gått (veckosvepet 14 dec). Hel timme, så att svaret går att cacha.
  const daytime = hour >= 5 && hour < 21;
  const from = daytime ? `${stockholmMinute(now + 6 * 3600_000).slice(0, 13)}:00` : `${day}T04:00`;
  useEffect(() => {
    let alive = true;
    setFirst(undefined);
    fetch(`${boardUrl(stopId, stopName, 'departures')}&time=${from}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!alive) return;
        const list: Departure[] = Array.isArray(data?.departures) ? data.departures : [];
        const next = list
          .filter((d) => d.status !== 'cancelled' && parseLocal(d.expectedAt) !== null)
          .sort((a, b) => (parseLocal(a.expectedAt) ?? 0) - (parseLocal(b.expectedAt) ?? 0))[0];
        setFirst(next || null);
      })
      .catch(() => alive && setFirst(null));
    return () => {
      alive = false;
    };
  }, [stopId, stopName, from]);

  const clock = first ? first.scheduledTime : '';
  const tomorrow = Boolean(first && first.expectedAt && first.expectedAt.slice(0, 10) !== stockholmDay(now));
  return (
    <>
      <strong style={{ display: 'block', fontSize: 'var(--fs-4)', color: colors.text }}>
        {daytime ? t('Inget går härifrån de närmaste timmarna.', 'Nothing leaves from here in the next few hours.') : t('Sista avgången har gått.', 'The last departure has left.')}
      </strong>
      <span style={{ display: 'block', marginTop: '4px' }}>
        {first === undefined
          ? daytime ? t('Letar upp nästa…', 'Looking up the next one…') : t('Letar upp morgonens första…', "Looking up the morning's first…")
          : first && daytime
          ? t(
              `Nästa går ${tomorrow ? 'i morgon ' : ''}${clock}: ${lineLabel(first.line, lang)} mot ${first.destination}.`,
              `The next leaves ${tomorrow ? 'tomorrow ' : ''}at ${clock}: ${lineLabel(first.line, lang)} to ${first.destination}.`
            )
          : first
          ? t(
              `Första går ${clock}: ${lineLabel(first.line, lang)} mot ${first.destination}.`,
              `The first leaves at ${clock}: ${lineLabel(first.line, lang)} to ${first.destination}.`
            )
          : t('Inga avgångar härifrån de närmaste timmarna.', 'No departures from here in the next few hours.')}
      </span>
    </>
  );
}
