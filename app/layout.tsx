import type { Metadata } from 'next';
import React from 'react';
// Archivo med både vikt- och breddaxel (62–125 %), ett typsnitt för hela appen.
import '@fontsource-variable/archivo/standard.css';
import './globals.css';
import { INTRO_SCRIPT, THEME_SCRIPT } from '../lib/theme';
import { PREFETCH_SCRIPT } from '../lib/prefetch';

export const metadata: Metadata = {
  title: 'alltid i tid – avgångar och ankomster i realtid',
  description: 'Se om du hinner, innan du springer. alltiditid: realtid för hela Sverige, lokalt, regionalt och flyg.',
  icons: {
    icon: [
      { url: '/favicon-v7.svg', type: 'image/svg+xml' },
    ],
    shortcut: '/favicon-v7.svg',
    apple: '/apple-touch-icon-v7.png',
  },
  manifest: '/manifest.webmanifest',
  metadataBase: new URL('https://alltiditid.se'),
  // Delningsbilden. functions/_middleware.js byter titel och text till hållplatsens
  // namn när en länk som /?h=…&n=Gullmarsplan delas.
  openGraph: {
    type: 'website',
    locale: 'sv_SE',
    siteName: 'alltid i tid',
    url: 'https://alltiditid.se/',
    title: 'alltid i tid – nästa avgång, i realtid',
    description: 'Se om du hinner. Realtid för hela Sverige: lokalt, regionalt och flyg.',
    images: [{ url: '/og-v5.png', width: 1200, height: 630, alt: 'alltid i tid: nästa avgång, i realtid' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'alltid i tid – nästa avgång, i realtid',
    description: 'Se om du hinner. Realtid för hela Sverige: lokalt, regionalt och flyg.',
    images: ['/og-v5.png'],
  },
  appleWebApp: {
    capable: true,
    // Namnet under ikonen på hemskärmen.
    title: 'alltid i tid',
    statusBarStyle: 'default',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="sv" suppressHydrationWarning>
      <head>
        {/* Startar hämtningen av tavlan innan React har laddat (lib/prefetch.ts). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: PREFETCH_SCRIPT }} />
        <meta name="theme-color" content="#121211" media="(prefers-color-scheme: dark)" />
        <meta name="theme-color" content="#ecece8" media="(prefers-color-scheme: light)" />
        {/*
          Google Analytics laddas inte här utan i lib/analytics.ts, och bara om ett
          mätnings-id finns och efter samtycke via ConsentBanner.

          Google AdSense är avstängt tills vidare. Annonskakor kräver samtycke
          (9 kap. 28 § LEK), och Google kräver en certifierad samtyckesruta (CMP med
          IAB TCF) för annonser i EES. Lägg tillbaka skriptet först tillsammans med en
          sådan, och uppdatera integritetstexten i components/InfoFooter.tsx:
          https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9262819807175676
        */}
      </head>
      <body
        style={{
          margin: 0,
          padding: '20px 16px',
          backgroundColor: 'var(--c-bg)',
          color: 'var(--c-text)',
          fontFamily: 'var(--font-text)',
        }}
      >
        {children}
      </body>
    </html>
  );
}
