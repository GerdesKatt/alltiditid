'use client';
import ThemeButton from './ThemeButton';

import React from 'react';
import { colors, fonts } from './styles';
import { useLang } from '../lib/i18n';

type Props = {
  onContactClick?: () => void;
  /** Ordmärket leder till Hem. */
  onHome?: () => void;
  /** "/" på sidor utan tavla, så att länkarna går till startsidan. */
  linkBase?: string;
  /** Inne i appen: byt vy och flytta fokus i stället för en ankarlänk som inte finns i vyn. */
  onBoardLink?: () => void;
  onAboutLink?: () => void;
};

// Minst 44 px höga tryckytor (var 15 px).
const navLink = {
  color: colors.textMuted,
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: '44px',
  padding: '0 4px',
} as const;

export default function Header({ onContactClick, onHome, onBoardLink, onAboutLink, linkBase = '' }: Props) {
  const { lang, t, setLang } = useLang();
  // Sidhuvudet ligger alltid fast i överkant, på alla flikar och sidor (Nils 30 nov 2026).
  // Höjden sparas i --header-h så att fasta rader under det (t.ex. Flyg-toppen) lägger sig precis under.
  React.useEffect(() => {
    const root = document.documentElement;
    const header = document.getElementById('sidhuvud');
    if (!header) return;
    const measure = () => root.style.setProperty('--header-h', `${header.offsetHeight}px`);
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(header);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return (
    <header
      id="sidhuvud"
      className="site-header"
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '14px 0 12px',
        marginBottom: '20px',
        backgroundColor: colors.headerBg,
        borderBottom: `1px solid ${colors.border}`,
        flexWrap: 'wrap',
        gap: '12px',
      }}
    >
      <a
        href={onHome ? "#alltiditid-app" : `${linkBase || "/"}`}
        onClick={(e) => {
          if (!onHome) return;
          e.preventDefault();
          onHome();
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '12px',
          textDecoration: 'none',
          maxWidth: '100%',
        }}
      >
        {/* Ordmärket: alltid i tid i gemener, orange prick över det fristående i, Archivo 800, under strecket (över hela skärmen, se .site-header), sloganen under. */}
        <span
          className="wordmark"
          style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}
        >
          <span
            style={{
              fontFamily: fonts.display,
              fontSize: 'var(--fs-5)',
              fontWeight: 800,
              letterSpacing: '-0.035em',
              lineHeight: 1,
              color: colors.text,
            }}
            role="img"
            aria-label="alltid i tid"
          >
            {/* Signaturen: pricken över "i" är signalorange, varumärkets varselfärg (se .wm-i i globals.css). */}
            <span aria-hidden="true">
              alltid <span className="wm-i">ı</span> tid
            </span>
          </span>
          <span
            className="site-tagline"
            style={{
              overflowWrap: 'anywhere',
              fontSize: 'var(--fs-1)',
              fontWeight: 400,
              color: colors.textDim,
              marginTop: '5px',
            }}
          >
            {t('För oss som inte kommer sent.', 'For those of us who are never late.')}
          </span>
        </span>
      </a>

      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 16px', marginLeft: 'auto' }}>
        <nav className="site-nav" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', fontSize: 'var(--fs-2)', fontWeight: 700 }}>
          <a
            href={`${linkBase}#avgangstavla`}
            className="site-nav-board"
            style={navLink}
            onClick={(e) => {
              if (!onBoardLink) return;
              e.preventDefault();
              onBoardLink();
            }}
          >
            {t('Tidtabell', 'Timetable')}
          </a>
          <a
            href={`${linkBase}#om-tjansten`}
            style={navLink}
            onClick={(e) => {
              if (!onAboutLink) return;
              e.preventDefault();
              onAboutLink();
            }}
          >
            {t('Om tjänsten', 'About')}
          </a>
          <a
            href={`${linkBase}#sidfot`}
            onClick={onContactClick}
            style={{ ...navLink, color: colors.text }}
          >
            {t('Kontakt', 'Contact')}
          </a>
        </nav>
        {/* Skärmläge och språk syns även på mobilen, där menyn är dold. */}
        <ThemeButton />
        <button
          type="button"
          onClick={() => setLang(lang === 'en' ? 'sv' : 'en')}
          lang={lang === 'en' ? 'sv' : 'en'}
          aria-label={lang === 'en' ? 'Byt till svenska' : 'Switch to English'}
          style={{
            ...navLink,
            gap: '6px',
            border: 'none',
            background: 'none',
            font: 'inherit',
            fontSize: 'var(--fs-2)',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
          </svg>
          {lang === 'en' ? 'Svenska' : 'English'}
        </button>
      </div>
    </header>
  );
}
