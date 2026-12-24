import type { Metadata } from 'next';
import React from 'react';
import './tag.css';

// Mallen för sidorna per tåg. functions/tag/[[path]].js fyller i #tag-innehall, titeln och robots
// (lib/trainPage.mjs) och tar bort appens skript, därför ett eget enkelt sidhuvud utan knappar.
export const metadata: Metadata = {
  title: 'Hur sent brukar tåget vara? | alltid i tid',
  description: 'Sök på tågnumret och se hur sent tåget brukar vara framme.',
  robots: 'noindex, follow',
};

export default function TrainPageShell() {
  return (
    <div className="app-shell tag-page">
      <header className="site-header tag-header">
        <a href="/" className="wordmark" aria-label="alltid i tid, till startsidan">
          <span aria-hidden="true">
            alltid <span className="wm-i">ı</span> tid
          </span>
        </a>
      </header>
      <main id="innehall">
        <div id="tag-innehall"></div>
      </main>
      <footer className="tag-footer">
        <a href="/">Avgångar i realtid</a>
        <a href="/tag">Fler tåg</a>
        <a href="/storningar">Störningar</a>
        <a href="/hallplatser">Alla hållplatser</a>
      </footer>
    </div>
  );
}
