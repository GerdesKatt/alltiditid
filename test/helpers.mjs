// Gemensamma hjälpare för API-testerna: lokala tider och ett anrop till Pages-funktionen.
import { onRequest, resetSlShared } from '../functions/api/trafik.js';

const pad = (n) => String(n).padStart(2, '0');

/**
 * Svensk tid som 'YYYY-MM-DDTHH:MM:SS', m minuter från nu (+ sekunder). Alltid Europe/Stockholm,
 * oavsett processens TZ, så att testerna också går att köra som servern (UTC).
 */
export function localAt(base, minutes, seconds = 0) {
  const d = new Date(base.getTime() + minutes * 60000 + seconds * 1000);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second}`;
}

/** Nu, avrundat till hel minut. */
export function minuteNow() {
  const now = new Date();
  now.setSeconds(0, 0);
  return now;
}

export async function board(qs, env) {
  // Varje test har egna påhittade SL-svar: inget delat svar från förra testet.
  resetSlShared();
  const res = await onRequest({
    request: new Request(`https://alltiditid.se/api/trafik?${qs}`),
    env,
    waitUntil() {},
  });
  return { status: res.status, body: await res.json() };
}
