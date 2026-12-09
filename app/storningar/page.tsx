import type { Metadata } from 'next';
import React from 'react';
import DisruptionsPage from '../../components/DisruptionsPage';

// Störningar (Nils 9 dec 2026): all störningsinfo på ett ställe, nåbar från sidfoten och tavlans störningsruta.
export const metadata: Metadata = {
  title: 'Störningar i trafiken just nu | alltid i tid',
  description: 'Störningar på järnvägen i hela Sverige, i Stockholm och Västra Götaland, och vädervarningar. Nu och planerat en vecka framåt.',
  alternates: { canonical: '/storningar' },
};

export default function StorningarPage() {
  return <DisruptionsPage />;
}
