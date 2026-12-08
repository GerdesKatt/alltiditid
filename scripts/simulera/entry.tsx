// Renderar de riktiga korten (Min resa och Mitt tåg) i jsdom med en påhittad Trafikverket-data.
// Byggs av scripts/simulera/run.mjs med esbuild. Inget nät: fetch byts mot scenariot.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import PlannedTripCard from '../../components/PlannedTripCard';
import MyTrainCard from '../../components/MyTrainCard';
import type { PlannedTrip } from '../../lib/plannedTrip';

async function flush() {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

/** Synlig text i kortet, rad för rad. */
function textOf(el: HTMLElement): string {
  const out: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      const s = (n.textContent || '').trim();
      if (s) out.push(s);
      return;
    }
    const e = n as HTMLElement;
    if (e.classList?.contains('sr-only') || e.getAttribute?.('aria-hidden') === 'true') return;
    const block = /^(P|DIV|LI|SECTION|OL|BUTTON)$/.test(e.tagName || '');
    if (block) out.push('\n');
    if (e.tagName === 'S') out.push('~~');
    n.childNodes.forEach(walk);
    if (e.tagName === 'S') out.push('~~');
  };
  walk(el);
  return out
    .join(' ')
    .replace(/ ?~~ ?/g, '~~')
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export async function renderPlanned(planned: PlannedTrip, now: number): Promise<string> {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(<PlannedTripCard planned={planned} now={now} onRemove={() => {}} />);
  });
  await flush();
  const text = textOf(host);
  await act(async () => root.unmount());
  host.remove();
  return text || '(kortet visas inte)';
}

export async function renderMyTrain(number: string, date: string, off: string): Promise<string> {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(<MyTrainCard train={{ number, date, off }} onOpen={() => {}} onPickByte={() => {}} onRemove={() => {}} />);
  });
  await flush();
  const text = textOf(host);
  await act(async () => root.unmount());
  host.remove();
  return text || '(kortet visas inte)';
}
