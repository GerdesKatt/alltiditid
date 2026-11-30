import React from 'react';
import { colors } from './styles';
import { useLang } from '../lib/i18n';

export type ParkingSpot = { name: string; meters: number; spaces?: number; free?: boolean };
export type ChargerSpot = { name: string; meters: number; points?: number; available?: number };

function distance(m: number, en: boolean) {
  if (m < 60) return en ? 'at the station' : 'vid stationen';
  return en ? `${m} m from the station` : `${m} m från stationen`;
}

/**
 * Pendlarparkering och laddning vid stationen, för den som tar bilen dit. Två tysta rader under
 * körtiden, bara när det finns något att säga. Källan står under, i sten.
 */
export default function CarParkInfo({ parking = [], chargers = [], chargersFrom }: { parking?: ParkingSpot[]; chargers?: ChargerSpot[]; chargersFrom?: string }) {
  const { lang, t } = useLang();
  const en = lang === 'en';
  const p = parking[0];
  const c = chargers[0];
  if (!p && !c) return null;
  const parkText = p
    ? [
        `${t('Pendlarparkering', 'Park and ride')}${p.name ? `: ${p.name}` : ''}`,
        distance(p.meters, en),
        p.spaces ? (en ? `${p.spaces} spaces` : `${p.spaces} platser`) : '',
        p.free === true ? t('gratis', 'free') : p.free === false ? t('avgift', 'fee') : '',
      ]
        .filter(Boolean)
        .join(', ')
    : '';
  const chargeText = c
    ? [
        `${t('Laddning', 'Charging')}${c.name ? `: ${c.name}` : ''}`,
        distance(c.meters, en),
        c.points
          ? c.available !== undefined
            ? en
              ? `${c.available} of ${c.points} free`
              : `${c.available} av ${c.points} lediga`
            : en
            ? `${c.points} points`
            : `${c.points} uttag`
          : '',
      ]
        .filter(Boolean)
        .join(', ')
    : '';
  return (
    <div style={{ margin: '8px 0 0', paddingTop: '6px', borderTop: `1px solid ${colors.border}` }}>
      {parkText ? <p style={{ margin: 0, color: colors.text }}>{parkText}.</p> : null}
      {chargeText ? <p style={{ margin: '2px 0 0', color: colors.text }}>{chargeText}.</p> : null}
      <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-1)', color: colors.textDim }}>
        {chargersFrom === 'nobil' && c
          ? t('Parkering © OpenStreetMap-bidragsgivare · laddning NOBIL av Enova, CC BY 4.0', 'Parking © OpenStreetMap contributors · charging NOBIL by Enova, CC BY 4.0')
          : t('© OpenStreetMap-bidragsgivare', '© OpenStreetMap contributors')}
      </p>
    </div>
  );
}
