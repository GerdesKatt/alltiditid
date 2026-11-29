import type { Metadata } from 'next';
import React from 'react';
import PickupPage from '../../components/PickupPage';

// Hämta (juryn 29 nov 2026): /hamta?tag=537&datum=2026-11-29&till=Lu&n=Lund%20C, från "Dela ankomst".
// Titeln och förhandsbilden har aldrig ett klockslag: länkförhandsvisare cachar per adress,
// så en tid blir snabbt fel. Stationens namn skrivs in av functions/_middleware.js.
export const metadata: Metadata = {
  title: 'Hämta vid tåget | alltid i tid',
  description: 'Tåget live och när du ska åka för att möta det. Utan app, utan konto.',
  robots: { index: false, follow: true },
  openGraph: {
    title: 'Hämta vid tåget',
    description: 'Tåget live och när du ska åka för att möta det. Utan app, utan konto.',
    images: [{ url: '/og-hamta-v1.png', width: 1200, height: 630, alt: 'Hämta: alltid i tid' }],
  },
  twitter: { card: 'summary_large_image', images: ['/og-hamta-v1.png'] },
};

export default function HamtaPage() {
  return <PickupPage />;
}
