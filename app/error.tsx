'use client';

import React, { useEffect } from 'react';
import { colors } from '../components/styles';

/**
 * Om en vy kraschar (oväntad data från en källa) visas en väg vidare i stället för en vit sida.
 * Buggpanelen 9 dec 2026: appen saknade felgräns helt.
 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const en = typeof document !== 'undefined' && document.documentElement.lang === 'en';
  return (
    <main id="innehall" className="app-shell" style={{ maxWidth: '860px', margin: '0 auto', padding: '24px 16px' }}>
      <h1 style={{ fontSize: 'clamp(1.5rem, 6vw, 2rem)', fontWeight: 800, lineHeight: 1.1, margin: '8px 0 10px' }}>
        {en ? 'Something went wrong here' : 'Något gick fel här'}
      </h1>
      <p style={{ color: colors.textDim, margin: '0 0 18px' }}>
        {en
          ? 'A traffic source sent something we did not expect. Try again, or check the operator’s own information.'
          : 'En trafikkälla skickade något vi inte väntade oss. Försök igen, eller kolla trafikbolagets egen information.'}
      </p>
      <p style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', margin: 0 }}>
        <button
          type="button"
          onClick={() => reset()}
          style={{ minHeight: '48px', padding: '0 18px', backgroundColor: colors.text, color: colors.bg, fontWeight: 700, border: 0, cursor: 'pointer' }}
        >
          {en ? 'Try again' : 'Försök igen'}
        </button>
        <a href="/" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '48px', padding: '0 18px', color: colors.text, fontWeight: 700 }}>
          {en ? 'Home' : 'Till startsidan'}
        </a>
      </p>
    </main>
  );
}
