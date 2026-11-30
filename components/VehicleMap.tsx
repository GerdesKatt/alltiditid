import React from 'react';
import { colors } from './styles';
import { useLang } from '../lib/i18n';

type MapStop = { name: string; lat?: number; lon?: number; passed?: boolean };
type Gps = { lat: number; lon: number; after: number };

const W = 320;
const H = 120;
const PAD = 14;

/**
 * Var är bussen nu? En liten karta över sträckan runt fordonet: hållplatserna som små
 * fyrkanter längs en linje, avklarad del i natt, kvar i sten, fordonet som en pulserande prick.
 * Ingen kartbild och inga anrop: bara hållplatsernas lägen och fordonets GPS.
 * Visas bara när GPS finns och minst tre hållplatser har lägen.
 */
export default function VehicleMap({ stops, gps }: { stops: MapStop[]; gps: Gps }) {
  const { t } = useLang();
  // Utsnittet: tre hållplatser bakåt och fyra framåt, så att skalan säger något i stan.
  const from = Math.max(0, gps.after - 3);
  const part = stops.slice(from, gps.after + 5).map((s, i) => ({ ...s, index: from + i })).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
  if (part.length < 3) return null;
  const lats = [...part.map((s) => s.lat as number), gps.lat];
  const lons = [...part.map((s) => s.lon as number), gps.lon];
  const k = Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
  const minX = Math.min(...lons) * k;
  const maxX = Math.max(...lons) * k;
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const scale = Math.min((W - 2 * PAD) / Math.max(maxX - minX, 1e-6), (H - 2 * PAD) / Math.max(maxY - minY, 1e-6));
  const offX = (W - (maxX - minX) * scale) / 2;
  const offY = (H - (maxY - minY) * scale) / 2;
  const pt = (lat: number, lon: number) => [offX + (lon * k - minX) * scale, H - (offY + (lat - minY) * scale)];
  const xy = part.map((s) => pt(s.lat as number, s.lon as number));
  const done = part.filter((s) => s.index <= gps.after).map((s) => pt(s.lat as number, s.lon as number));
  const [vx, vy] = pt(gps.lat, gps.lon);
  const path = (list: number[][]) => list.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const next = stops[gps.after + 1];
  // Namn bara på nästa hållplats, så att kartan inte blir en lista.
  const labels = [{ i: part.findIndex((s) => s.index === gps.after + 1), bold: true }].filter((l) => l.i >= 0);
  return (
    <figure style={{ margin: '0 0 12px', borderTop: `1px solid ${colors.border}`, paddingTop: '8px' }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={t(`Karta: fordonet är på väg mot ${next ? next.name : 'slutet'}.`, `Map: the vehicle is heading for ${next ? next.name : 'the end'}.`)}
        style={{ display: 'block', maxHeight: '140px' }}
      >
        <path d={path(xy)} fill="none" stroke={colors.textDim} strokeWidth="1" />
        {done.length > 1 ? <path d={`${path(done)} L${vx.toFixed(1)} ${vy.toFixed(1)}`} fill="none" stroke={colors.text} strokeWidth="2" /> : null}
        {part.map((s, i) => (
          <rect
            key={s.index}
            x={xy[i][0] - 3}
            y={xy[i][1] - 3}
            width="6"
            height="6"
            fill={s.index <= gps.after ? colors.text : colors.bg}
            stroke={colors.text}
            strokeWidth="1"
          />
        ))}
        {labels.map(({ i, bold }) => {
          const [x, y] = xy[i];
          const right = x < W / 2;
          return (
            <text
              key={`l${i}`}
              x={right ? x + 9 : x - 9}
              y={y + 4}
              textAnchor={right ? 'start' : 'end'}
              fontSize="11"
              fontWeight={bold ? 700 : 400}
              fill={bold ? colors.text : colors.textDim}
              fontFamily="inherit"
            >
              {part[i].name}
            </text>
          );
        })}
        <circle className="vehicle-dot" cx={vx} cy={vy} r="6" fill="var(--rose)" stroke={colors.text} strokeWidth="2" />
      </svg>
    </figure>
  );
}
