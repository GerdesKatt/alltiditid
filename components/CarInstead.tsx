'use client';

import React, { useEffect, useState } from 'react';
import { colors } from './styles';
import { useLang } from '../lib/i18n';
import { loadStopIndex, stopPageFor } from '../lib/stopIndex';
import { directionsLink, durationText, stationByName } from '../lib/carInstead.mjs';
import { track } from '../lib/track';

type Point = { lat: number; lon: number };

/**
 * "Bil i stället" (v3): tåget är inställt. En lugn rad med körtiden till tågets mål, med kön
 * nu där Trafikverket mäter den, och en länk till vägbeskrivningen. Inget anrop förrän tåget
 * faktiskt är inställt.
 */
export default function CarInstead({ stopId, from, fromName, destination }: { stopId: string; from?: Point | null; fromName?: string; destination: string }) {
  const { lang, t } = useLang();
  const [ends, setEnds] = useState<{ from: Point; to: Point & { name: string } } | null>(null);
  const [drive, setDrive] = useState<{ minutes: number; delayMin: number | null } | null>(null);

  useEffect(() => {
    let alive = true;
    loadStopIndex().then((index) => {
      if (!alive || !index) return;
      const page = stopPageFor(index, stopId);
      const named = !from && !page && fromName ? stationByName(index.list, fromName) : null;
      const start = from || (page ? { lat: page.lat, lon: page.lon } : null) || (named ? { lat: named.lat, lon: named.lon } : null);
      const to = stationByName(index.list, destination);
      if (start && to && Math.abs(start.lat - to.lat) + Math.abs(start.lon - to.lon) > 0.01) setEnds({ from: start, to });
    });
    return () => {
      alive = false;
    };
  }, [stopId, from?.lat, from?.lon, fromName, destination]);

  useEffect(() => {
    if (!ends) return;
    let alive = true;
    fetch('/api/trafik?action=drive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: ends.from, to: { lat: ends.to.lat, lon: ends.to.lon } }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (alive && d && Number.isFinite(d.minutes)) setDrive({ minutes: d.minutes, delayMin: Number.isFinite(d.delayMin) ? d.delayMin : null });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ends]);

  if (!ends) return null;
  const total = drive ? drive.minutes + (drive.delayMin || 0) : null;
  return (
    <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-2)' }}>
      <strong>{t('Med bil i stället:', 'By car instead:')}</strong>{' '}
      {total !== null
        ? drive && drive.delayMin
          ? t(`ca ${durationText(total)} till ${ends.to.name}, med trafiken nu (+${drive.delayMin} min).`, `about ${durationText(total, lang)} to ${ends.to.name}, with traffic now (+${drive.delayMin} min).`)
          : t(`ca ${durationText(total)} till ${ends.to.name}.`, `about ${durationText(total, lang)} to ${ends.to.name}.`)
        : t(`till ${ends.to.name}.`, `to ${ends.to.name}.`)}{' '}
      <a
        href={directionsLink(ends.from, ends.to)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => track('funktion', 0, 'bil_istallet')}
        style={{ color: colors.text, fontWeight: 700 }}
      >
        {t('Vägbeskrivning', 'Directions')}
      </a>
    </p>
  );
}
