'use client';

import React, { useEffect, useState } from 'react';
import { colors } from './styles';
import { useLang } from '../lib/i18n';

type Conditions = {
  route?: string;
  camera: { name: string; url: string; at: string | null } | null;
  weather: { name: string; air: number | null; road: number | null; wind: number | null; at: string | null } | null;
  events: { id: string; kind: string; severity: number; place: string; road: string }[];
  checkedAt?: string;
};

const deg = (n: number) => `${n > 0 ? '' : n < 0 ? '−' : ''}${Math.abs(Math.round(n))}°`;

/**
 * Vägfärjor (v3): under färjelägets tavla, kamerabilden vid leden, vägvädret och störningar
 * från Trafikverket. Hämtas var femte minut; inget visas om Trafikverket inte har något.
 */
export default function FerryConditions({ stopId }: { stopId: string }) {
  const { t } = useLang();
  const [data, setData] = useState<Conditions | null>(null);

  useEffect(() => {
    let alive = true;
    function load() {
      fetch(`/api/trafik?action=ferryroad&harbor=${encodeURIComponent(stopId)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((d) => alive && d && setData(d))
        .catch(() => {});
    }
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 300_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [stopId]);

  if (!data || (!data.camera && !data.weather && !data.events?.length)) return null;
  const w = data.weather;
  const weatherParts = w
    ? [
        w.air !== null ? t(`luft ${deg(w.air)}`, `air ${deg(w.air)}`) : '',
        w.road !== null ? t(`vägbana ${deg(w.road)}`, `road ${deg(w.road)}`) : '',
        w.wind !== null ? t(`vind ${Math.round(w.wind)} m/s`, `wind ${Math.round(w.wind)} m/s`) : '',
      ].filter(Boolean)
    : [];
  const slippery = w && w.road !== null && w.road <= 0;

  return (
    <section aria-label={t('Vid färjeläget', 'At the ferry berth')} style={{ marginTop: '18px', paddingTop: '14px', borderTop: `1px solid ${colors.border}` }}>
      <h2 style={{ margin: 0, fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.textDim, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
        {t('Vid färjeläget', 'At the ferry berth')}
      </h2>
      {data.events?.length ? (
        <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
          {data.events.map((ev) => (
            <li key={ev.id} style={{ margin: '4px 0 0', fontWeight: 700, color: ev.severity >= 4 ? colors.amber : colors.text }}>
              {ev.severity >= 4 ? <span aria-hidden="true">⚠ </span> : null}
              {ev.place}
            </li>
          ))}
        </ul>
      ) : null}
      {weatherParts.length ? (
        <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-3)' }}>
          <strong>{t('Vägväder:', 'Road weather:')}</strong> {weatherParts.join(', ')}.
          {slippery ? <strong style={{ color: colors.amber }}> {t('Risk för halka.', 'Risk of ice.')}</strong> : null}
        </p>
      ) : null}
      {data.camera ? (
        <figure style={{ margin: '10px 0 0' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={data.camera.url}
            alt={t(`Kamerabild från Trafikverket: ${data.camera.name}`, `Camera image from the Swedish Transport Administration: ${data.camera.name}`)}
            loading="lazy"
            style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 'var(--radius-card)', backgroundColor: colors.surface }}
          />
          <figcaption style={{ marginTop: '4px', fontSize: 'var(--fs-2)', color: colors.textDim }}>
            {data.camera.name}
            {data.camera.at ? ` · ${data.camera.at}` : ''}
          </figcaption>
        </figure>
      ) : null}
      <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-1)', color: colors.textDim }}>
        {t('Trafikverket', 'Swedish Transport Administration')}
        {w?.name ? ` · ${t('väderstation', 'weather station')} ${w.name}` : ''}
        {data.checkedAt ? ` · ${data.checkedAt}` : ''}
      </p>
    </section>
  );
}
