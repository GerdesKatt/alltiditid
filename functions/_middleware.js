// Körs före varje förfrågan till Cloudflare Pages.
//
// 1. resx.se (kortdomänen) skickas vidare till alltiditid.se med samma sökväg
//    och parametrar, så att resx.se/?h=740021705&n=Gullmarsplan fungerar.
// 2. En delad hållplatslänk (/?h=…&n=…) får hållplatsens namn i titeln och i
//    delningstexten, så att förhandsvisningen i Messenger, iMessage och Slack
//    visar "Gullmarsplan" i stället för en allmän rubrik. Länkförhandsvisare
//    kör inget JavaScript, därför görs det här och inte i appen.
// 3. Korta länkar för QR-lappar (/q/cafe-x/slussen) skickas vidare med koden som
//    källa (lib/shortLink.mjs).
// 4. En Hämta-länk (/hamta?tag=…&n=Lund%20C) får stationens namn i titeln, men aldrig ett
//    klockslag: förhandsvisningen cachas och tiden blir snabbt fel (lib/pickupMeta.mjs).
// 5. Svar från /api/ får X-Robots-Tag: noindex. Google får läsa tavlan när den visar en
//    hållplatssida (app/robots.ts), men JSON-svaren ska aldrig synas i sökresultaten.

import { shortLinkTarget } from '../lib/shortLink.mjs';
import { pickupMeta } from '../lib/pickupMeta.mjs';

const SHORT_HOSTS = new Set(['resx.se', 'www.resx.se']);
const SITE = 'https://alltiditid.se';

function stopFromUrl(url) {
  const id = (url.searchParams.get('h') || '').trim();
  if (!/^\d{6,12}(,\d{6,12}){0,3}$/.test(id)) return null;
  const name = (url.searchParams.get('n') || '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!name) return null;
  return { id, name, arrivals: url.searchParams.get('visa') === 'ankomster' };
}

class SetContent {
  constructor(value) {
    this.value = value;
  }
  element(el) {
    el.setInnerContent(this.value);
  }
}

class SetAttr {
  constructor(value) {
    this.value = value;
  }
  element(el) {
    el.setAttribute('content', this.value);
  }
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  if (SHORT_HOSTS.has(url.hostname)) {
    return Response.redirect(`${SITE}${url.pathname}${url.search}`, 301);
  }

  const short = shortLinkTarget(url.pathname);
  if (short) {
    // 302: en lapp kan få ett nytt mål senare utan att webbläsare minns det gamla.
    return Response.redirect(`${url.origin}${short}`, 302);
  }

  const response = await context.next();
  if (url.pathname.startsWith('/api/')) {
    const headers = new Headers(response.headers);
    headers.set('X-Robots-Tag', 'noindex');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  if (request.method === 'GET' && (url.pathname === '/hamta' || url.pathname === '/hamta/')) {
    const meta = pickupMeta(url);
    if (!meta || !(response.headers.get('Content-Type') || '').includes('text/html')) return response;
    return new HTMLRewriter()
      .on('title', new SetContent(meta.title))
      .on('meta[name="description"]', new SetAttr(meta.description))
      .on('meta[property="og:title"]', new SetAttr(meta.ogTitle))
      .on('meta[property="og:description"]', new SetAttr(meta.description))
      .on('meta[name="twitter:title"]', new SetAttr(meta.ogTitle))
      .on('meta[name="twitter:description"]', new SetAttr(meta.description))
      .transform(response);
  }
  if (request.method !== 'GET' || url.pathname !== '/') return response;
  const stop = stopFromUrl(url);
  if (!stop) return response;
  if (!(response.headers.get('Content-Type') || '').includes('text/html')) return response;

  const what = stop.arrivals ? 'Ankomster' : 'Avgångar';
  const title = `${stop.name} – ${what.toLowerCase()} i realtid | alltid i tid`;
  const description = `${what} från ${stop.name} i realtid, med förseningar och störningar.`;
  const shareUrl = `${SITE}/?h=${encodeURIComponent(stop.id)}&n=${encodeURIComponent(stop.name)}${
    stop.arrivals ? '&visa=ankomster' : ''
  }`;

  return new HTMLRewriter()
    .on('title', new SetContent(title))
    .on('meta[name="description"]', new SetAttr(description))
    .on('meta[property="og:title"]', new SetAttr(`${stop.name} – ${what.toLowerCase()} i realtid`))
    .on('meta[property="og:description"]', new SetAttr(description))
    .on('meta[property="og:url"]', new SetAttr(shareUrl))
    .on('meta[name="twitter:title"]', new SetAttr(`${stop.name} – ${what.toLowerCase()} i realtid`))
    .on('meta[name="twitter:description"]', new SetAttr(description))
    .transform(response);
}
