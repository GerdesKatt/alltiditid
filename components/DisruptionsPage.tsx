'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Header from './Header';
import ModeTabs, { type MenuKey } from './ModeTabs';
import Icon from './Icon';
import { formatLines } from './DisruptionBox';
import { colors, labelStyle, textInput } from './styles';
import { useLang } from '../lib/i18n';
import { inSenderName } from '../lib/disruptionText.mjs';
import { NEAR_KM, matchesQuery, placeFromStops, smartMatch, withNearStops, whenText, type NearPlace, type PageDisruption } from '../lib/disruptionsPage.mjs';
import { loadStopIndex } from '../lib/stopIndex';
import { stockholmClock } from '../lib/sweTime.mjs';

type Source = { name: string; ok: boolean; missing?: boolean; savedAt?: string };
type Data = { items: PageDisruption[]; sources: Source[]; updatedAt: string };

/** Varannan minut, som serverns cache. Bara när sidan syns. */
const REFRESH_MS = 120_000;

/** Grupperna i den ordning de visas, med vilken källa som fyller dem. */
const GROUPS: { from: string; label: string; labelEn: string }[] = [
  // Krisinformation.se: myndigheternas råd (storm, stängda vägar, kris).
  { from: 'Krisinformation', label: 'Råd från myndigheterna', labelEn: 'Advice from the authorities' },
  { from: 'Trafikverket', label: 'Järnvägen i hela Sverige', labelEn: 'Railways, all of Sweden' },
  { from: 'SL', label: 'Stockholm', labelEn: 'Stockholm' },
  { from: 'Västtrafik', label: 'Västra Götaland', labelEn: 'Western Sweden' },
  // Skånetrafiken, UL, Östgötatrafiken med flera (GTFS Sweden 3 ServiceAlerts).
  { from: '*region', label: 'Övriga Sverige: regionala trafikbolag', labelEn: 'Rest of Sweden: regional operators' },
  { from: 'SMHI', label: 'Väder som kan påverka trafiken', labelEn: 'Weather that may affect traffic' },
];

const tabButton = (active: boolean): React.CSSProperties => ({
  minHeight: '44px',
  padding: '0 2px',
  marginRight: '20px',
  border: 'none',
  borderBottom: `2px solid ${active ? colors.text : 'transparent'}`,
  background: 'none',
  color: active ? colors.text : colors.textDim,
  fontSize: 'var(--fs-3)',
  fontWeight: 700,
  cursor: 'pointer',
});

export default function DisruptionsPage() {
  const { lang, t } = useLang();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [phase, setPhase] = useState<'now' | 'planned'>('now');
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => Date.now());
  // Orten i sökfältet, så att störningar i närheten också kommer med (Nils 9 dec 2026).
  const [place, setPlace] = useState<NearPlace | null>(null);

  useEffect(() => {
    const q = query.trim();
    setPlace(null);
    if (q.length < 2 || /^\d+[a-z]?$/i.test(q)) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      const index = await loadStopIndex();
      const stops = index ? index.list : [];
      const fromList = placeFromStops(q, stops);
      if (fromList) {
        if (alive) setPlace(fromList);
        return;
      }
      // Inte en känd hållplats: fråga platssöket (samma som Vart ska du?), en gång när man slutat skriva.
      if (q.length < 3) return;
      try {
        const res = await fetch(`/api/trafik?action=places&q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const json = await res.json();
        const hit = Array.isArray(json.places) ? json.places.find((p: { lat?: number; lon?: number }) => Number.isFinite(p.lat) && Number.isFinite(p.lon)) : null;
        if (hit && alive) setPlace(withNearStops({ lat: hit.lat, lon: hit.lon }, String(hit.name || q).split(',')[0], stops));
      } catch {
        // Bara textfiltret.
      }
    }, 450);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  // ?q=Hallsberg från tavlans länk "Alla störningar" fyller i filtret.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q) setQuery(q.slice(0, 60));
  }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await fetch('/api/trafik?action=disruptions');
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as Data;
        if (!alive) return;
        // Ett svar utan lista ska inte ge en vit sida.
        if (!json || !Array.isArray(json.items)) throw new Error('form');
        setData(json);
        setFailed(false);
        setNow(Date.now());
      } catch {
        if (alive) setFailed(true);
      }
    }
    load();
    const id = window.setInterval(load, REFRESH_MS);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  function goTab(key: MenuKey) {
    window.location.href = key === 'trafik' ? '/' : `/?flik=${key}`;
  }

  const filtered = useMemo(() => (data ? data.items.filter((d) => smartMatch(d, query, place)) : []), [data, query, place]);
  // Hur många som kom med för att de ligger nära, inte för att namnet stod i texten.
  const nearOnly = place && data ? filtered.filter((d) => !matchesQuery(d, query)).length : 0;
  const counts = {
    now: filtered.filter((d) => d.phase === 'now').length,
    planned: filtered.filter((d) => d.phase === 'planned').length,
  };
  const shown = filtered.filter((d) => d.phase === phase);
  const down = (data?.sources || []).filter((s) => !s.ok && !s.missing);
  // Den äldsta sparade listan som visas i stället för en källa som inte svarar.
  const savedAt = down.map((s) => s.savedAt).filter(Boolean).sort()[0];
  const savedNote = savedAt ? stockholmClock(Date.parse(savedAt)) : '';

  let body: React.ReactNode;
  if (!data && !failed) {
    body = <p style={{ color: colors.textDim, margin: '16px 0' }}>{t('Hämtar störningarna…', 'Loading disruptions…')}</p>;
  } else if (!data) {
    body = (
      <p style={{ color: colors.textDim, margin: '16px 0' }}>
        {t(
          'Störningarna går inte att hämta just nu. Se avgångarna på din hållplats, där syns det som gäller den.',
          'Disruptions cannot be loaded right now. Check the departures at your stop, where what affects it is shown.'
        )}
      </p>
    );
  } else if (shown.length === 0) {
    body = (
      <p style={{ color: colors.textDim, margin: '16px 0' }}>
        {query
          ? t(`Inget som matchar "${query}". Prova ett annat namn, eller töm fältet.`, `Nothing matches "${query}". Try another name, or clear the field.`)
          : phase === 'now'
            ? t('Inga kända störningar just nu.', 'No known disruptions right now.')
            : t('Inget planerat den närmaste veckan.', 'Nothing planned for the coming week.')}
      </p>
    );
  } else {
    body = GROUPS.map((g) => {
      const list = shown.filter((d) => (g.from === '*region' ? Boolean(d.region) : d.from === g.from && !d.region));
      if (list.length === 0) return null;
      return (
        <section key={g.from} aria-labelledby={`grupp-${g.from}`} style={{ marginTop: '24px' }}>
          <h2 id={`grupp-${g.from}`} style={{ ...labelStyle, margin: 0, paddingTop: '8px', borderTop: `1px solid ${colors.borderStrong}` }}>
            {t(g.label, g.labelEn)} · {list.length}
          </h2>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {list.map((d, i) => (
              <li key={`${d.id}-${i}`} style={{ padding: '12px 0', borderBottom: `1px solid ${colors.border}` }}>
                {d.lines.length && d.lines[0] !== 'Tåg' && d.lines[0] !== 'Väder' && d.lines[0] !== 'Råd' ? (
                  <p style={{ margin: '0 0 2px', fontSize: 'var(--fs-2)', fontWeight: 700, color: d.phase === 'now' ? colors.delayedText : colors.textSoft }}>
                    {formatLines(d.lines.slice(0, 12), lang)}
                    {d.lines.length > 12 ? ` +${d.lines.length - 12}` : ''}
                  </p>
                ) : null}
                <p style={{ margin: 0, fontSize: 'var(--fs-3)', fontWeight: 700, lineHeight: 1.4, display: 'flex', gap: '6px', alignItems: 'baseline' }}>
                  {d.phase === 'now' && d.severity >= 3 ? (
                    <span style={{ color: colors.delayedText, flex: 'none' }}>
                      <Icon name="alert" size={16} />
                    </span>
                  ) : null}
                  <span>{inSenderName(lang === 'en' && d.titleEn ? d.titleEn : d.title, d.from)}</span>
                </p>
                {d.text ? (
                  <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-2)', lineHeight: 1.5, color: colors.textSoft }}>{inSenderName(d.text, d.from)}</p>
                ) : null}
                <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
                  {d.region ? `${d.region} · ` : ''}
                  {d.stops.length ? `${d.stops.join(', ')} · ` : ''}
                  {whenText(d, now, lang)}
                  {d.from !== 'SMHI' ? ` · ${t(`Meddelande från ${d.from}`, `Message from ${d.from}`)}` : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      );
    });
  }

  return (
    <div className="app-shell" style={{ maxWidth: '860px', margin: '0 auto' }}>
      <a href="#innehall" className="skip-link">
        {t('Hoppa till innehållet', 'Skip to content')}
      </a>
      <Header linkBase="/" />
      <main id="innehall" tabIndex={-1} style={{ maxWidth: 'var(--read-width)', margin: '0 auto', paddingBottom: '96px', outline: 'none' }}>
        <ModeTabs active={null} onChange={goTab} hasJourney={false} />
        <h1 style={{ fontSize: 'var(--fs-5)', fontWeight: 800, margin: '16px 0 4px' }}>{t('Störningar', 'Disruptions')}</h1>
        <p style={{ margin: '0 0 12px', fontSize: 'var(--fs-2)', color: colors.textSoft, lineHeight: 1.5 }}>
          {t(
            'Allt vi vet om störningar i trafiken, på ett ställe: järnvägen i hela Sverige, lokaltrafiken i Stockholm, Västra Götaland och de flesta andra län, och vädret.',
            'Everything we know about traffic disruptions in one place: railways across Sweden, local transport in Stockholm, Western Sweden and most other counties, and the weather.'
          )}
        </p>
        <label htmlFor="storning-filter" className="sr-only">
          {t('Filtrera på station, linje eller ort', 'Filter by station, line or place')}
        </label>
        <input
          id="storning-filter"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('Station, linje eller ort', 'Station, line or place')}
          autoComplete="off"
          style={textInput(colors.borderStrong)}
        />
        {place && query.trim() ? (
          <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim }}>
            {t(
              `Visar också störningar inom ${NEAR_KM} km från ${place.name}${nearOnly ? ` (${nearOnly} till)` : ''}.`,
              `Also showing disruptions within ${NEAR_KM} km of ${place.name}${nearOnly ? ` (${nearOnly} more)` : ''}.`
            )}
          </p>
        ) : null}
        <div role="tablist" aria-label={t('När', 'When')} style={{ display: 'flex', marginTop: '8px' }}>
          <button type="button" role="tab" aria-selected={phase === 'now'} onClick={() => setPhase('now')} style={tabButton(phase === 'now')}>
            {t('Nu', 'Now')} {data ? `(${counts.now})` : ''}
          </button>
          <button type="button" role="tab" aria-selected={phase === 'planned'} onClick={() => setPhase('planned')} style={tabButton(phase === 'planned')}>
            {t('Planerat, 7 dagar', 'Planned, 7 days')} {data ? `(${counts.planned})` : ''}
          </button>
        </div>
        {down.length ? (
          <p role="status" style={{ margin: '12px 0 0', fontSize: 'var(--fs-2)', fontWeight: 700, color: colors.delayedText, display: 'flex', gap: '6px' }}>
            <Icon name="alert" size={16} />
            {t(
              `${down.map((s) => s.name).join(' och ')} svarar inte just nu. ${savedNote ? `Visar listan från ${savedNote}.` : 'Det som saknas därifrån kan ändå gälla.'}`,
              `${down.map((s) => s.name).join(' and ')} is not responding right now. ${savedNote ? `Showing the list from ${savedNote}.` : 'Disruptions from there may still apply.'}`
            )}
          </p>
        ) : null}
        {/* Bara antalet läses upp, inte hela listan vid varje tangenttryck (buggpanelen). */}
        <p className="sr-only" role="status">
          {data ? t(`${filtered.length} störningar`, `${filtered.length} disruptions`) : ''}
        </p>
        <div>{body}</div>
        <p style={{ margin: '28px 0 0', fontSize: 'var(--fs-2)', color: colors.textDim, lineHeight: 1.5 }}>
          {t(
            'Lokaltrafiken i Halland, Sörmland, Jämtland, Västerbotten och Norrbotten saknas här; deras störningar syns på hållplatsens avgångar. Kontrollera alltid trafikbolagets information på plats.',
            'Local transport in Halland, Sörmland, Jämtland, Västerbotten and Norrbotten is missing here; their disruptions are shown on the stop’s departures. Always check the operator’s information on site.'
          )}
          {data ? ` ${t('Uppdaterad', 'Updated')} ${stockholmClock(Date.parse(data.updatedAt))}.` : ''}
        </p>
        <p style={{ margin: '12px 0 0', fontSize: 'var(--fs-2)' }}>
          <a href="/" style={{ color: colors.text, fontWeight: 700 }}>
            {t('Se avgångar', 'See departures')}
          </a>
        </p>
      </main>
    </div>
  );
}
