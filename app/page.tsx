import type { Metadata } from 'next';
import React from 'react';
import App from '../components/App';
import StopLinks from '../components/StopLinks';
import Tr from '../components/Tr';
import { colors } from '../components/styles';
import { STOP_PAGES } from '../lib/stops';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

/** Länkar till de mest trafikerade hållplatserna, så att sökmotorerna hittar sidorna. */
function PopularStops() {
  const links = STOP_PAGES.slice(0, 24).map((s) => ({ slug: s.slug, name: s.name }));
  return (
    <section style={{ margin: '18px 0' }}>
      <StopLinks title="Populära hållplatser" titleEn="Popular stops" links={links} />
      <p style={{ margin: '12px 0 0', fontSize: '0.875rem' }}>
        <a href="/hallplatser" style={{ color: colors.text, fontWeight: 700 }}>
          <Tr sv="Alla hållplatser" en="All stops" />
        </a>
        {/* Vägen in till tågsidorna för sökmotorerna (functions/tag). */}
        <a href="/tag" style={{ color: colors.text, fontWeight: 700, marginLeft: '18px' }}>
          <Tr sv="Hur sent brukar tåget vara?" en="How late is the train usually? (in Swedish)" />
        </a>
      </p>
    </section>
  );
}

export default function HomePage() {
  return <App intro={<PopularStops />} />;
}
