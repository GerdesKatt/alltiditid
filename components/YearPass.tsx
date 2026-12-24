'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { drawPass } from '../lib/passPoster';
import { loadPassTrips, PASS_EVENT } from '../lib/passStore';
import { sharePoster } from '../lib/poster';
import { claimToday } from '../lib/claimStore';
import { defaultYear, passLine, passText, passYears, yearPass, type PassTrip } from '../lib/yearPass.mjs';
import { track } from '../lib/track';
import { useLang } from '../lib/i18n';
import { colors, fonts } from './styles';
import Icon from './Icon';

const MONTHS = {
  sv: ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

const plain: React.CSSProperties = { minHeight: '44px', border: 'none', background: 'none', color: colors.text, font: 'inherit', cursor: 'pointer' };

/**
 * Årspasset sist under Min resa: en rad tills man trycker, sedan bilden och Dela.
 * Visas först när minst en resa är framme.
 */
export default function YearPass() {
  const { lang, t } = useLang();
  const [trips, setTrips] = useState<PassTrip[]>([]);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState('');
  const [places, setPlaces] = useState(true);
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const sync = () => setTrips(loadPassTrips());
    sync();
    window.addEventListener(PASS_EVENT, sync);
    return () => window.removeEventListener(PASS_EVENT, sync);
  }, []);

  const years = useMemo(() => passYears(trips), [trips]);
  const year = years.includes(picked) ? picked : defaultYear(years, claimToday());
  const pass = useMemo(() => yearPass(trips, year), [trips, year]);

  // Bilden ritas i förväg: telefonens delningsruta måste öppnas direkt i trycket.
  useEffect(() => {
    if (!open || !pass) return;
    let active = true;
    let url = '';
    setFailed(false);
    drawPass(
      passText(pass, lang, { places }),
      passLine(pass),
      { months: MONTHS[lang], slogan: t('För oss som inte kommer sent.', 'For those of us who are never late.') },
      getComputedStyle(document.body).fontFamily
    )
      .catch(() => null)
      .then((blob) => {
        if (!active) return;
        if (!blob) {
          setFailed(true);
          return;
        }
        url = URL.createObjectURL(blob);
        setImage({ blob, url });
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
      setImage(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pass, places, lang]);

  if (!pass) return null;
  const text = passText(pass, lang, { places });
  const unknown = pass.trips - pass.known;
  return (
    <section aria-labelledby="arspass-rubrik" style={{ margin: '28px 0 0', maxWidth: '40rem', borderTop: `1px solid ${colors.text}` }}>
      <h2 id="arspass-rubrik" style={{ margin: 0 }}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            if (!open) track('funktion', 0, 'arspass_visa');
            setOpen(!open);
          }}
          style={{ ...plain, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px', width: '100%', padding: '10px 0', textAlign: 'left' }}
        >
          <span style={{ fontFamily: fonts.display, fontSize: 'var(--fs-4)', fontWeight: 800 }}>{t(`Ditt ${year}`, `Your ${year}`)}</span>
          <span style={{ fontSize: 'var(--fs-2)', fontWeight: 400, color: colors.textDim }}>
            {text.big} {text.unit} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
          </span>
        </button>
      </h2>
      {open ? (
        <div style={{ fontSize: 'var(--fs-2)', lineHeight: 1.45 }}>
          {years.length > 1 ? (
            <div role="group" aria-label={t('Välj år', 'Choose year')} style={{ display: 'flex', gap: '16px' }}>
              {years.map((y) => (
                <button key={y} type="button" aria-pressed={y === year} onClick={() => setPicked(y)} style={{ ...plain, minWidth: '44px', padding: 0, fontWeight: 700, borderBottom: `2px solid ${y === year ? colors.text : 'transparent'}` }}>
                  {y}
                </button>
              ))}
            </div>
          ) : null}
          {failed ? (
            <p role="alert" style={{ margin: '8px 0' }}>{t('Bilden gick inte att rita. Stäng och öppna igen.', "Couldn't draw the image. Close and open it again.")}</p>
          ) : (
            <div style={{ width: '100%', maxWidth: '22rem', aspectRatio: '4 / 5', marginTop: '8px', backgroundColor: 'var(--rose)' }}>
              {image ? (
                <img
                  src={image.url}
                  width={1080}
                  height={1350}
                  alt={`${text.title}: ${text.big} ${text.unit}. ${text.verdict} ${text.rows.map(([a, b]) => `${a}: ${b}.`).join(' ')}`}
                  style={{ display: 'block', width: '100%', height: 'auto' }}
                />
              ) : null}
            </div>
          )}
          {pass.places.length ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', marginTop: '8px', fontWeight: 700, cursor: 'pointer' }}>
              <input type="checkbox" checked={places} onChange={(e) => setPlaces(e.target.checked)} style={{ width: '22px', height: '22px', margin: 0, accentColor: 'currentColor' }} />
              {t('Visa resmålen i bilden', 'Show destinations in the image')}
            </label>
          ) : null}
          <button
            type="button"
            disabled={!image}
            onClick={async () => {
              if (!image) return;
              track('funktion', 0, 'arspass_dela');
              if (!(await sharePoster(image.blob, `alltid-i-tid-${year}.png`))) setFailed(true);
            }}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px', width: '100%', maxWidth: '22rem', minHeight: '48px', marginTop: '8px', border: 'none', background: colors.text, color: colors.bg, font: 'inherit', fontSize: 'var(--fs-3)', fontWeight: 700, cursor: 'pointer' }}
          >
            <Icon name="share" size={20} /> {t('Dela bilden', 'Share the image')}
          </button>
          <p style={{ margin: '10px 0 0', color: colors.textDim }}>
            {t('Resor du sparat eller följt här, räknade bara i din webbläsare.', 'Trips you saved or followed here, counted only in your browser.')}
            {unknown > 0 && pass.known > 0
              ? t(` ${unknown} av dem saknar livetid och räknas varken som sena eller i tid.`, ` ${unknown} of them had no live time and count as neither late nor on time.`)
              : ''}
            {pass.flights ? t(' Flyg räknas på avgången när landningen inte syns.', ' Flights are judged by departure when the landing is not shown.') : ''}
          </p>
        </div>
      ) : null}
    </section>
  );
}
