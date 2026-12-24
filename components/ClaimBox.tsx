'use client';
import React, { useEffect, useState } from 'react';
import Icon from './Icon';
import { colors, fonts } from './styles';
import { useLang } from '../lib/i18n';
import { track } from '../lib/track';
import { claimCaveat, claimFacts, claimHeadline, claimRight, daysLeft, shortDate, type Claim } from '../lib/claims.mjs';
import { CLAIMS_EVENT, claimIsDone, claimToday, loadOpenClaims, removeClaim } from '../lib/claimStore';
import { flightHelpUrl } from '../lib/compensation';

const action: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: '44px',
  padding: '0 14px',
  border: `1px solid ${colors.borderStrong}`,
  background: 'none',
  color: colors.text,
  fontFamily: 'inherit',
  fontSize: 'var(--fs-2)',
  fontWeight: 700,
  textDecoration: 'none',
  cursor: 'pointer',
};

/** Vad resan kan ge, senaste dag att söka, vägen dit och uppgifterna till formuläret. */
export function ClaimBody({ claim }: { claim: Claim }) {
  const { lang, t } = useLang();
  const [copied, setCopied] = useState<'' | 'yes' | 'no'>('');
  const flight = claim.kind === 'flight';
  const left = daysLeft(claim, claimToday());

  async function copy() {
    track('funktion', 0, 'ersattning_kopiera');
    try {
      await navigator.clipboard.writeText(claimFacts(claim, lang));
      setCopied('yes');
    } catch {
      setCopied('no');
    }
    setTimeout(() => setCopied(''), 4000);
  }

  return (
    <>
      <p style={{ margin: '4px 0 0' }}>
        {claimRight(claim, lang)} {claimCaveat(claim, lang)}
      </p>
      {claim.kind === 'transit' && claim.estimated && !claim.long ? (
        // Bara medan det går att välja: den som tar taxi får betalt för den i stället för biljetten.
        <p style={{ margin: '4px 0 0' }}>
          {t(
            'Många bolag betalar i stället taxi eller egen bil, upp till cirka 1 500 kr. Kolla bolagets regler först och spara kvittot.',
            'Many operators pay for a taxi or your own car instead, up to about SEK 1,500. Check their rules first and keep the receipt.'
          )}
        </p>
      ) : null}
      {flight ? (
        <p style={{ margin: '4px 0 0' }}>
          {t(
            'Sök själv hos flygbolaget. Säger de nej, eller inte svarar på sex veckor, går du vidare till ARN (150 kr).',
            'Claim directly from the airline. If they say no, or don’t answer in six weeks, take it to ARN, the consumer complaints board (SEK 150).'
          )}
          {claim.company ? (
            <>
              {' '}
              <a
                href={flightHelpUrl(claim.cancelled)}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: colors.text, fontWeight: 700 }}
              >
                {t('Steg för steg hos Konsumentverket', 'Step by step (in Swedish)')}
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      <p style={{ margin: '6px 0 0', fontWeight: 700 }}>
        <span style={left <= 14 ? { color: colors.amber } : undefined}>
          {left <= 14 ? <Icon name="alert" size={14} /> : null}
          {left <= 14 ? ' ' : ''}
          {t(`Sök senast ${shortDate(claim.deadline, lang)}.`, `Claim by ${shortDate(claim.deadline, lang)}.`)}
        </span>
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
        <a href={claim.url} target="_blank" rel="noopener noreferrer" onClick={() => track('funktion', 0, flight ? 'ersattning_sok_flyg' : 'ersattning_sok')} style={action}>
          {claim.company ? t(`Sök hos ${claim.company}`, `Claim from ${claim.company}`) : t('Så söker du', 'How to claim (in Swedish)')}
        </a>
        <button type="button" onClick={copy} style={action}>
          {t('Kopiera uppgifterna', 'Copy the details')}
        </button>
        {copied ? (
          <span role="status" style={{ fontSize: 'var(--fs-2)', fontWeight: 700 }}>
            {copied === 'yes' ? t('Kopierat, klistra in i formuläret', 'Copied, paste it into the form') : t('Gick inte att kopiera', "Couldn't copy")}
          </span>
        ) : null}
      </div>
    </>
  );
}

/** Ett sparat krav, när resan inte längre syns på tavlan (ett flyg försvinner strax efter start). */
export function useStoredClaim(id: string): Claim | null {
  const [claim, setClaim] = useState<Claim | null>(null);
  useEffect(() => {
    const sync = () => setClaim((id && loadOpenClaims().find((c) => c.id === id)) || null);
    sync();
    window.addEventListener(CLAIMS_EVENT, sync);
    return () => window.removeEventListener(CLAIMS_EVENT, sync);
  }, [id]);
  return claim;
}

/** Rutan på resans eget kort: under ett streck, med varselfärg på det som hänt. */
export default function ClaimBox({ claim, headline = true }: { claim: Claim; headline?: boolean }) {
  const { lang, t } = useLang();
  // Redan sökt: kortet tjatar inte.
  const [done, setDone] = useState(false);
  useEffect(() => {
    const sync = () => setDone(claimIsDone(claim.id));
    sync();
    window.addEventListener(CLAIMS_EVENT, sync);
    return () => window.removeEventListener(CLAIMS_EVENT, sync);
  }, [claim.id]);
  if (done) return null;
  return (
    <div role="group" aria-label={t('Ersättning', 'Compensation')} style={{ marginTop: '12px', paddingTop: '10px', borderTop: `1px solid ${colors.text}`, fontSize: 'var(--fs-2)', lineHeight: 1.45 }}>
      <strong style={{ display: 'block', fontSize: 'var(--fs-3)', color: headline ? colors.amber : colors.text }}>
        {headline ? (
          <>
            <Icon name="alert" size={16} /> {claimHeadline(claim, lang)}
          </>
        ) : (
          t('Ersättning', 'Compensation')
        )}
      </strong>
      <ClaimBody claim={claim} />
    </div>
  );
}

/**
 * "Ersättning att söka" under Min resa: sena och inställda resor man följt, tills man sökt eller tiden
 * gått ut. `skip` är resorna som redan visar rutan på sitt eget kort.
 */
export function ClaimList({ skip }: { skip: string[] }) {
  const { lang, t } = useLang();
  const [claims, setClaims] = useState<Claim[]>([]);
  // En rad var tills man trycker, så att "Vart ska du?" får plats under.
  const [open, setOpen] = useState('');
  const key = skip.join('\n');
  useEffect(() => {
    const sync = () => setClaims(loadOpenClaims(key ? key.split('\n') : []));
    sync();
    window.addEventListener(CLAIMS_EVENT, sync);
    return () => window.removeEventListener(CLAIMS_EVENT, sync);
  }, [key]);
  if (claims.length === 0) return null;
  return (
    <section aria-labelledby="ersattning-rubrik" style={{ margin: '0 0 22px', maxWidth: '40rem', borderTop: `1px solid ${colors.text}`, paddingTop: '10px' }}>
      <h2 id="ersattning-rubrik" style={{ margin: 0, fontFamily: fonts.display, fontSize: 'var(--fs-4)', fontWeight: 800 }}>
        {t('Ersättning att söka', 'Compensation to claim')}
      </h2>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {claims.map((c, i) => {
          const shown = open === c.id;
          const urgent = daysLeft(c, claimToday()) <= 14;
          return (
            <li key={c.id} style={{ borderTop: i ? `1px solid ${colors.border}` : 'none', fontSize: 'var(--fs-2)', lineHeight: 1.45 }}>
              <button
                type="button"
                aria-expanded={shown}
                onClick={() => setOpen(shown ? '' : c.id)}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px', width: '100%', minHeight: '44px', padding: '8px 0', border: 'none', background: 'none', color: colors.text, font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
              >
                <span style={{ minWidth: 0 }}>
                  <strong style={{ display: 'block', fontSize: 'var(--fs-3)', overflowWrap: 'anywhere' }}>{claimHeadline(c, lang)}</strong>
                  <span style={{ color: colors.textDim }}>
                    {c.what} · {shortDate(c.date, lang)}
                  </span>
                  {shown ? null : (
                    <span style={{ color: urgent ? colors.amber : colors.textDim, fontWeight: urgent ? 700 : 400 }}>
                      {' '}
                      · {t(`sök senast ${shortDate(c.deadline, lang)}`, `claim by ${shortDate(c.deadline, lang)}`)}
                    </span>
                  )}
                </span>
                <span aria-hidden="true">{shown ? '▴' : '▾'}</span>
              </button>
              {shown ? (
                <div style={{ paddingBottom: '12px' }}>
                  <ClaimBody claim={c} />
                  <button
                    type="button"
                    onClick={() => {
                      track('funktion', 0, 'ersattning_klar');
                      removeClaim(c);
                    }}
                    style={{ ...action, border: 'none', padding: 0, marginTop: '4px', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                  >
                    {t('Klart, ta bort', 'Done, remove')}
                    <span className="sr-only"> {c.what}</span>
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
