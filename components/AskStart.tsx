'use client';
import React, { useEffect, useRef, useState } from 'react';
import { colors } from './styles';
import { useLang } from '../lib/i18n';
import { listKey } from '../lib/listKeys';
import { loadStopIndex, stopPageFor } from '../lib/stopIndex';
import { rememberPositionAllowed } from '../lib/visits';
import { track } from '../lib/track';
import PlaceSuggest, { type ChosenPlace } from './PlaceSuggest';

type Start = { name: string; lat: number; lon: number };

type Props = {
  /** Målet: öppnar Min resa och söker resan därifrån man är. */
  onGoal: (text: string, place?: ChosenPlace) => void;
  /** Var man är, när positionen är avstängd eller man valt en annan start (null = min plats). */
  onStartAt: (start: Start | null) => void;
  /** Till Avgångar: dina hållplatser och det som går nära dig. */
  onDepartures: () => void;
};

/** Läget för positionen: frågar vi, har vi den, eller är den avstängd. */
type Pos = 'unknown' | 'granted' | 'asking' | 'denied' | 'lost';

/**
 * Startskärmen: en fråga och en ruta. "Vart ska du?" utgår från din plats. Positionen frågas
 * om först när du söker (eller direkt om du redan sagt ja), och är den avstängd frågar vi var
 * du är i stället (Nils idé 8 dec 2026). Avgångar ligger kvar en rad under och i menyn.
 */
export default function AskStart({ onGoal, onStartAt, onDepartures }: Props) {
  const { t } = useLang();
  const [goal, setGoal] = useState('');
  const [goalPlace, setGoalPlace] = useState<ChosenPlace | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [pos, setPos] = useState<Pos>('unknown');
  // Annan start: inskriven när positionen är avstängd, eller när man tryckt Ändra.
  const [other, setOther] = useState(false);
  const [fromText, setFromText] = useState('');
  const [fromPick, setFromPick] = useState<ChosenPlace | null>(null);
  const [fromOpen, setFromOpen] = useState(false);
  const [start, setStart] = useState<Start | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fromRef = useRef<HTMLInputElement>(null);

  // Redan sagt ja eller nej i webbläsaren: då vet vi det innan man skriver.
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    if (!navigator.geolocation) {
      setPos('denied');
      return;
    }
    navigator.permissions
      ?.query({ name: 'geolocation' as PermissionName })
      .then((r) => {
        if (r.state === 'granted') setPos('granted');
        if (r.state === 'denied') setPos('denied');
        r.onchange = () => setPos(r.state === 'granted' ? 'granted' : r.state === 'denied' ? 'denied' : 'unknown');
      })
      .catch(() => undefined);
  }, []);

  const needFrom = (pos === 'denied' || pos === 'lost' || other) && !start;

  // Frågar om positionen (webbläsarens egen fråga om det behövs). true = vi vet var du är.
  function ask(): Promise<boolean> {
    if (pos === 'granted') return Promise.resolve(true);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPos('denied');
      return Promise.resolve(false);
    }
    setPos('asking');
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        () => {
          rememberPositionAllowed(true);
          setPos('granted');
          resolve(true);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            rememberPositionAllowed(false);
            setPos('denied');
          } else setPos('lost');
          resolve(false);
        },
        { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 }
      );
    });
  }

  // Den inskrivna starten till en punkt: valt förslag direkt, annars som Hem gör (action=nearby).
  async function resolveFrom(): Promise<Start | null> {
    if (fromPick && Number.isFinite(fromPick.lat) && Number.isFinite(fromPick.lon)) {
      return { name: fromPick.name, lat: fromPick.lat as number, lon: fromPick.lon as number };
    }
    if (fromPick?.kind === 'stop' && fromPick.id) {
      const hit = stopPageFor(await loadStopIndex(), fromPick.id);
      if (hit) return { name: fromPick.name, lat: hit.lat, lon: hit.lon };
    }
    const text = fromText.trim();
    if (text.length < 2) return null;
    const data = await fetch('/api/trafik?action=nearby', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: text, wide: true }),
    })
      .then((r) => r.json())
      .catch(() => null);
    const p = data?.place;
    if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null;
    return { name: String(p.name || text), lat: p.lat, lon: p.lon };
  }

  // picked: ett förslag man tryckt på i listan. Då söker vi direkt med det (Nils 16 dec 2026:
  // "det hände inget när jag tryckte på den").
  async function go(picked?: ChosenPlace) {
    const text = (picked ? picked.name : goal).trim();
    const place = picked || goalPlace;
    if (text.length < 2) {
      setError(t('Skriv vart du ska.', 'Type where you are going.'));
      document.getElementById('fraga-vart')?.focus();
      return;
    }
    setError('');
    setGoalOpen(false);
    setFromOpen(false);
    setBusy(true);
    try {
      let from = start;
      if (needFrom) {
        if (fromText.trim().length < 2) {
          setError(t('Skriv var du är, så tar vi det därifrån.', 'Type where you are and we take it from there.'));
          fromRef.current?.focus();
          return;
        }
        from = await resolveFrom();
        if (!from) {
          setError(t(`Hittade ingen plats som heter ”${fromText.trim()}”. Prova en hållplats eller en gatuadress.`, `Found no place called "${fromText.trim()}". Try a stop or a street address.`));
          fromRef.current?.focus();
          return;
        }
        setStart(from);
      }
      if (from) {
        onStartAt(from);
      } else {
        const ok = await ask();
        if (!ok) {
          // Positionen gick inte att få: frågan "Var är du nu?" syns nu, målet står kvar.
          setTimeout(() => fromRef.current?.focus(), 0);
          return;
        }
        onStartAt(null);
      }
      track('funktion', 0, from ? 'fraga_start_annan' : 'fraga_start_plats');
      onGoal(text, place || undefined);
    } finally {
      setBusy(false);
    }
  }

  const input: React.CSSProperties = {
    display: 'block',
    width: '100%',
    boxSizing: 'border-box',
    minHeight: '56px',
    padding: '0 14px',
    border: `1px solid ${colors.text}`,
    borderRadius: 0,
    background: colors.surface,
    color: colors.text,
    fontSize: 'var(--fs-4)',
    fontFamily: 'inherit',
  };
  const link: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: '44px',
    padding: 0,
    border: 'none',
    background: 'none',
    color: colors.text,
    font: 'inherit',
    fontWeight: 700,
    textDecoration: 'underline',
    cursor: 'pointer',
  };

  const fromLine = start ? (
    <>
      {t('Från ', 'From ')}
      <strong>{start.name}</strong>.{' '}
    </>
  ) : pos === 'asking' ? (
    <>{t('Letar efter dig… ', 'Looking for you… ')}</>
  ) : (
    <>{t('Från din plats. ', 'From where you are. ')}</>
  );

  return (
    <section aria-labelledby="fraga-rubrik" className="fraga-start" style={{ padding: '8vh 0 32px' }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
        noValidate
      >
        <h1 id="fraga-rubrik" style={{ margin: '0 0 18px', fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 'var(--fs-6)', lineHeight: 1, letterSpacing: '-0.01em' }}>
          <label htmlFor="fraga-vart">{t('Vart ska du?', 'Where to?')}</label>
        </h1>
        <input
          id="fraga-vart"
          type="text"
          spellCheck={false}
          autoComplete="off"
          enterKeyHint="go"
          role="combobox"
          aria-expanded={goalOpen}
          aria-controls="fraga-vart-lista"
          value={goal}
          onChange={(e) => {
            setGoal(e.target.value);
            setGoalPlace(null);
            setGoalOpen(true);
            setError('');
          }}
          onKeyDown={(e) => {
            if (listKey(e, 'fraga-vart-lista')) return;
            if (e.key === 'Escape') setGoalOpen(false);
          }}
          placeholder={t('Hållplats, adress eller plats', 'Stop, address or place')}
          style={input}
        />
        {goalOpen ? (
          <PlaceSuggest
            text={goal}
            listId="fraga-vart-lista"
            onPick={(p) => {
              setGoal(p.name);
              setGoalPlace(p);
              setGoalOpen(false);
              void go(p);
            }}
          />
        ) : null}

        {needFrom ? (
          <div style={{ marginTop: '18px' }}>
            <label htmlFor="fraga-fran" style={{ display: 'block', margin: '0 0 8px', fontSize: 'var(--fs-3)', fontWeight: 700, lineHeight: 1.4 }}>
              {other && pos !== 'denied' && pos !== 'lost'
                ? t('Var är du nu?', 'Where are you now?')
                : pos === 'lost'
                  ? t('Telefonen hittar dig inte just nu. Var är du nu?', "Your phone can't find you right now. Where are you now?")
                  : t('Din platsdata verkar vara avstängd. Var är du nu?', 'Your location seems to be turned off. Where are you now?')}
            </label>
            <input
              ref={fromRef}
              id="fraga-fran"
              type="text"
              spellCheck={false}
              autoComplete="off"
              enterKeyHint="go"
              role="combobox"
              aria-expanded={fromOpen}
              aria-controls="fraga-fran-lista"
              value={fromText}
              onChange={(e) => {
                setFromText(e.target.value);
                setFromPick(null);
                setFromOpen(true);
                setError('');
              }}
              onKeyDown={(e) => {
                if (listKey(e, 'fraga-fran-lista')) return;
                if (e.key === 'Escape') setFromOpen(false);
              }}
              placeholder={t('Hållplats eller adress', 'Stop or address')}
              style={{ ...input, minHeight: '48px', fontSize: 'var(--fs-3)', border: `1px solid ${colors.borderStrong}` }}
            />
            {fromOpen ? (
              <PlaceSuggest
                text={fromText}
                listId="fraga-fran-lista"
                onPick={(p) => {
                  setFromText(p.name);
                  setFromPick(p);
                  setFromOpen(false);
                }}
              />
            ) : null}
            {pos === 'denied' ? (
              <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-2)', color: colors.textSoft, lineHeight: 1.5 }}>
                {/iPhone|iPad|iPod/.test(typeof navigator === 'undefined' ? '' : navigator.userAgent)
                  ? t('Vill du hellre utgå från din plats: Inställningar → Integritet och säkerhet → Platstjänster → Safari-webbplatser → Vid användning.', 'Prefer your location: Settings → Privacy & Security → Location Services → Safari Websites → While Using.')
                  : t('Vill du hellre utgå från din plats: tillåt den i webbläsarens inställningar för sidan.', 'Prefer your location: allow it in the browser settings for this site.')}
              </p>
            ) : null}
          </div>
        ) : (
          <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-2)', color: colors.textSoft, lineHeight: 1.5 }}>
            {fromLine}
            <button
              type="button"
              style={{ ...link, fontWeight: 400 }}
              onClick={() => {
                if (start) {
                  // Tillbaka till din plats.
                  setStart(null);
                  setFromText('');
                  setFromPick(null);
                  setOther(false);
                  onStartAt(null);
                  return;
                }
                setOther(true);
                setTimeout(() => fromRef.current?.focus(), 0);
              }}
            >
              {start ? t('Utgå från min plats', 'Use my location') : t('Ändra', 'Change')}
            </button>
          </p>
        )}

        {error ? (
          <p role="alert" style={{ margin: '10px 0 0', fontSize: 'var(--fs-2)', lineHeight: 1.5 }}>
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={busy}
          className="press"
          style={{ marginTop: '18px', minHeight: '52px', width: '100%', border: `1px solid ${colors.text}`, borderRadius: 0, background: colors.text, color: colors.bg, fontWeight: 700, fontSize: 'var(--fs-3)', cursor: 'pointer' }}
        >
          {busy ? t('Söker…', 'Searching…') : t('Visa vägen', 'Show the way')}
        </button>
      </form>

      <p style={{ margin: '28px 0 0', borderTop: `1px solid ${colors.border}`, paddingTop: '6px' }}>
        <button type="button" style={link} onClick={onDepartures}>
          {t('Avgångar nära dig och dina hållplatser', 'Departures near you and your stops')}
          <span aria-hidden="true" style={{ marginLeft: '6px', textDecoration: 'none' }}>→</span>
        </button>
      </p>
    </section>
  );
}
