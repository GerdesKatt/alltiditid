import React from 'react';
import { useLang } from '../lib/i18n';
import { trainDetails, trainHeadline, trainKind, type TrainStats } from '../lib/trainStats.mjs';
import { colors } from './styles';

const LABELS_SV = ['i tid', '3–5', '6–14', '15–29', '30+ min'];
const LABELS_EN = ['on time', '3–5', '6–14', '15–29', '30+ min'];

/** Hur sent just det här tåget brukar gå härifrån (dep) eller vara framme (arr): omdömet, detaljerna och fördelningen i staplar. */
export default function TrainStatsBox({ stats, what = 'dep' }: { stats: TrainStats; what?: 'dep' | 'arr' }) {
  const { lang, t } = useLang();
  const labels = lang === 'en' ? LABELS_EN : LABELS_SV;
  const top = Math.max(1, ...stats.bars);
  const details = trainDetails(stats, lang);
  const total = stats.n + stats.x;
  const since = new Date(`${stats.since}T12:00:00Z`).toLocaleDateString(lang === 'en' ? 'en-GB' : 'sv-SE', { day: 'numeric', month: 'short', timeZone: 'Europe/Stockholm' });
  return (
    <div style={{ borderTop: `1px solid ${colors.border}`, paddingTop: '8px' }}>
      <strong style={{ display: 'block', color: trainKind(stats) === 'risky' ? colors.amber : colors.text }}>{trainHeadline(stats, lang, what)}</strong>
      {details ? <span style={{ display: 'block', marginTop: '2px' }}>{details}</span> : null}
      {stats.n > 0 ? (
        // Staplarna säger samma sak som texten ovanför, så skärmläsaren hoppar över dem.
        <div aria-hidden="true" style={{ display: 'flex', gap: '6px', marginTop: '8px', maxWidth: '320px' }}>
          {stats.bars.map((n, i) => (
            <div key={labels[i]} style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 'var(--fs-1)', fontVariantNumeric: 'tabular-nums' }}>
              <div style={{ height: '52px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
                <span>{n || ''}</span>
                <div style={{ height: `${n ? Math.max(3, Math.round((n / top) * 32)) : 1}px`, backgroundColor: !n ? colors.border : i >= 3 ? colors.amber : colors.textDim }} />
              </div>
              <span style={{ whiteSpace: 'nowrap' }}>{labels[i]}</span>
            </div>
          ))}
        </div>
      ) : null}
      <span style={{ display: 'block', marginTop: '4px', fontSize: 'var(--fs-1)' }}>
        {t(
          `${total} ${what === 'arr' ? 'ankomster' : 'avgångar'} sedan ${since} · verkliga tider från Trafikverket`,
          `${total} ${what === 'arr' ? 'arrivals' : 'departures'} since ${since} · actual times from Trafikverket`
        )}
      </span>
    </div>
  );
}
