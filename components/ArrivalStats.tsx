import React, { useEffect, useState } from 'react';
import { useLang } from '../lib/i18n';
import type { PlanLeg } from '../lib/plannedTrip';
import { trainDetails, trainHeadline, trainKind, type TrainStats } from '../lib/trainStats.mjs';
import TrainStatsBox from './TrainStatsBox';
import { colors } from './styles';

const memo = new Map<string, Promise<TrainStats | null>>();

function load(numbers: string, station: string, time: string): Promise<TrainStats | null> {
  const qs = new URLSearchParams({ action: 'ankomststatistik', number: numbers, station, time }).toString();
  let p = memo.get(qs);
  if (!p) {
    p = fetch(`/api/trafik?${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((b) => (b && b.stats && Array.isArray(b.stats.bars) ? (b.stats as TrainStats) : null))
      .catch(() => {
        // Ett fel sparas inte: nästa visning försöker igen.
        memo.delete(qs);
        return null;
      });
    memo.set(qs, p);
  }
  return p;
}

/**
 * Hur sent tåget brukar vara framme på stationen där man kliver av (Nils 24 dec 2026), ur verkliga
 * ankomsttider. Visar inget förrän det finns mätningar. `box` ger staplarna också.
 */
export default function ArrivalStats({ numbers, station, time, box = false }: { numbers: string; station: string; time: string; box?: boolean }) {
  const { lang } = useLang();
  const [stats, setStats] = useState<TrainStats | null>(null);
  useEffect(() => {
    let alive = true;
    setStats(null);
    if (numbers && station && time) load(numbers, station, time).then((s) => alive && setStats(s));
    return () => {
      alive = false;
    };
  }, [numbers, station, time]);
  if (!stats) return null;
  if (box) {
    return (
      <div style={{ marginTop: '10px', fontSize: 'var(--fs-2)', color: colors.textDim }}>
        <TrainStatsBox stats={stats} what="arr" />
      </div>
    );
  }
  return (
    <span style={{ display: 'block', marginTop: '2px', fontSize: 'var(--fs-2)', lineHeight: 1.4, color: colors.textDim }}>
      <span style={trainKind(stats) === 'risky' ? { color: colors.amber, fontWeight: 700 } : undefined}>{trainHeadline(stats, lang, 'arr')}.</span>{' '}
      {trainDetails(stats, lang)}
    </span>
  );
}

/** Tågnumren att slå upp för en del av resan: ResRobots tågnummer, annars siffrorna sist i linjenamnet. '' för annat än tåg. */
export function legTrainNumbers(leg: PlanLeg): string {
  if (leg.kind !== 'ride' || (leg.mode !== 'train' && leg.mode !== 'commuter') || leg.replacement) return '';
  // Linjenummer som 40 och 43 är inga tågnummer.
  const inName = /(\d{2,6})$/.exec(leg.line.trim())?.[1] || '';
  const shown = leg.mode === 'commuter' && inName.length < 3 ? '' : inName;
  return Array.from(new Set([leg.trainNumber || '', shown].filter(Boolean))).join(',');
}
