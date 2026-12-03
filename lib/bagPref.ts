/**
 * "Jag ska checka in väska": ett val som gäller alla flyg tills man ändrar det, eftersom
 * de flesta antingen brukar ha väska eller inte. Sparas bara i webbläsaren.
 */
const KEY = 'alltiditid:flyg-vaska';
export const BAG_PREF_EVENT = 'alltiditid:flyg-vaska';

export function loadBagPref(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function storeBagPref(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(KEY, '1');
    else window.localStorage.removeItem(KEY);
  } catch {
    // Gäller tills sidan laddas om.
  }
  try {
    window.dispatchEvent(new Event(BAG_PREF_EVENT));
  } catch {
    // Inget fönster.
  }
}
