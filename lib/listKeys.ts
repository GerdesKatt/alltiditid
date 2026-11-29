import type React from 'react';

/**
 * Piltangenter i ett sökfält vars förslag ligger i en lista med role="option" (granskningen
 * 29 nov, punkt 13). Fältet säger redan att det är en kombinationsruta: då ska pil ned och upp
 * gå mellan förslagen, Enter välja det markerade och skärmläsaren få veta vilket det är.
 * Ger true när tangenten togs om hand.
 */
export function listKey(e: React.KeyboardEvent<HTMLInputElement>, listId: string): boolean {
  const input = e.currentTarget;
  const list = document.getElementById(listId);
  const options = list ? Array.from(list.querySelectorAll<HTMLElement>('[role="option"]')) : [];
  const current = options.findIndex((o) => o.getAttribute('aria-selected') === 'true');
  const mark = (index: number) => {
    options.forEach((o, i) => {
      o.id = `${listId}-${i}`;
      o.setAttribute('aria-selected', i === index ? 'true' : 'false');
    });
    if (index >= 0) {
      input.setAttribute('aria-activedescendant', `${listId}-${index}`);
      options[index].scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  };
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    mark(current < 0 ? (step > 0 ? 0 : options.length - 1) : (current + step + options.length) % options.length);
    return true;
  }
  if (e.key === 'Enter' && current >= 0) {
    e.preventDefault();
    input.removeAttribute('aria-activedescendant');
    (options[current].querySelector<HTMLElement>('button') || options[current]).click();
    return true;
  }
  // Ny text: markeringen gäller inte längre.
  if (current >= 0 && e.key.length === 1) mark(-1);
  return false;
}
