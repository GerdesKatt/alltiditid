/**
 * Sidorna per tåg och sträcka (/tag, /tag/535, /tag/stockholm-c-malmo-c): hur sent tåget brukar vara
 * framme, station för station, ur samma mätningar som tavlan (lib/trainStats.mjs).
 *
 * Tågnumren är inte kända när sajten byggs, så sidan görs i en Pages Function (functions/tag/[[path]].js):
 * innehållet härifrån läggs i den statiska mallen app/tag/page.tsx. Sidan har inget skript, så att
 * Google läser samma sak som besökaren. Rena funktioner, testade i test/trainpage.test.mjs.
 */
import { compensationThreshold } from './compensationRule.mjs';
import { slugify } from './stopList.mjs';
import { MIN_FOR_LABEL, statsFor, summarizeTrains, trainDetails, trainHeadline, trainKind } from './trainStats.mjs';

export const SITE = 'https://alltiditid.se';
/** Så många stationer på vägen får statistik; varje station läser upp till 60 rader i D1. */
export const MAX_STAT_STOPS = 16;
/** Så många tåg med omdöme innan en sträcka får synas i sök. */
export const MIN_ROUTE_TRAINS = 3;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Vad adressen pekar på: { kind: 'index' | 'sitemap' | 'train' | 'route' | 'none', key }. */
export function trainPath(pathname) {
  const rest = String(pathname || '').replace(/^\/tag\/?/, '').replace(/\/$/, '');
  if (!rest) return { kind: 'index', key: '' };
  if (rest === 'sitemap.xml') return { kind: 'sitemap', key: '' };
  if (/^[1-9]\d{0,5}$/.test(rest)) return { kind: 'train', key: rest };
  if (/^[a-z0-9]+(-[a-z0-9]+)+$/.test(rest) && rest.length <= 90) return { kind: 'route', key: rest };
  return { kind: 'none', key: '' };
}

/** "Stockholm C" + "Malmö C" → "stockholm-c-malmo-c" */
export function routeSlug(from, to) {
  const a = slugify(from);
  const b = slugify(to);
  return a && b && a !== b ? `${a}-${b}` : '';
}

/** Hållplatssidan för en station, bland sidorna som finns ("Lund C" → "lund-centralstation"). */
export function stationSlug(name, slugs) {
  const own = slugify(name);
  const tries = [own, own.replace(/-c$/, '-centralstation'), own.replace(/-c$/, '-central'), `${own}-station`];
  return tries.find((s) => slugs.has(s)) || '';
}

/**
 * En körning av tåget ur Trafikverkets annonseringar för två dygn. Samma nummer kan gälla flera
 * körningar: gårdagens slutbit efter midnatt (Öresundstågen byter datum i Malmö), eller en lös rad från
 * ett annat tåg. Ett långt uppehåll skiljer dem åt. Den körning som har flest stationer gäller, annars den första.
 */
export function pickRun(announcements) {
  const sorted = (announcements || [])
    .filter((a) => a && a.AdvertisedTimeAtLocation && a.LocationSignature && a.Advertised !== false && a.Deleted !== true)
    .map((a) => ({ a, at: Date.parse(a.AdvertisedTimeAtLocation), end: a.ActivityType === 'Ankomst' }))
    .filter((r) => Number.isFinite(r.at))
    .sort((x, y) => x.at - y.at || Number(y.end) - Number(x.end));
  const runs = [];
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    const gap = prev ? (r.at - prev.at) / 60_000 : Infinity;
    const restarts = prev && prev.end && !r.end && prev.a.LocationSignature !== r.a.LocationSignature;
    if (gap > (restarts ? 60 : 480)) runs.push([]);
    runs[runs.length - 1].push(r.a);
  });
  const size = (run) => new Set(run.map((a) => a.LocationSignature)).size;
  return runs.reduce((best, run) => (size(run) > size(best) ? run : best), runs[0] || []);
}

/** Tåg som går en slinga (Pågatågen runt Malmö) är vid samma station två gånger: två rader, i rätt ordning. */
export function splitLoops(stops) {
  const at = (p) => `${p.date || ''}T${p.scheduled}`;
  return (stops || [])
    .flatMap((s) => {
      if (!s.arrival || !s.departure || at(s.arrival) <= at(s.departure)) return [s];
      const { arrival, ...first } = s;
      const { departure, ...second } = s;
      return [first, { ...second, arrival }];
    })
    .map((s, i) => ({ s, i, at: at(s.arrival || s.departure) }))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.i - b.i))
    .map((r) => r.s);
}

/**
 * Stationerna som mäts: avgången från den första, ankomsten till övriga. Går tåget vid fler än
 * MAX_STAT_STOPS stationer tas de jämnt fördelat, alltid med den sista.
 * @returns {[number, string, string, string][]} [plats i resan, signatur, 'D' | 'A', timme]
 */
export function statStops(stops) {
  const all = (stops || [])
    .map((s, i) => {
      const part = i === 0 ? s.departure : s.arrival;
      return part && s.signature ? [i, s.signature, i === 0 ? 'D' : 'A', part.scheduled.slice(0, 2)] : null;
    })
    .filter(Boolean);
  if (all.length <= MAX_STAT_STOPS) return all;
  const step = (all.length - 1) / (MAX_STAT_STOPS - 1);
  return Array.from({ length: MAX_STAT_STOPS }, (_, k) => all[Math.round(k * step)]);
}

/**
 * Det som sparas för ett tåg. `rows` är mätningarna: { i, day, part } där part börjar med "535 12 6".
 * @param {{ number: string, product: string, operator?: string, from?: string, to?: string, stops: any[] }} journey
 */
export function trainRecord(journey, rows, { km = null, long = false, slugs = new Set() } = {}) {
  const stops = journey.stops || [];
  const byStop = new Map();
  for (const r of rows || []) {
    if (!byStop.has(r.i)) byStop.set(r.i, []);
    byStop.get(r.i).push(r);
  }
  const list = stops
    .map((s, i) => {
      const part = i === 0 ? s.departure || s.arrival : s.arrival || s.departure;
      if (!part) return null;
      const hour = part.scheduled.slice(0, 2);
      const measured = summarizeTrains((byStop.get(i) || []).map((r) => ({ hour, day: r.day, trains: String(r.part).split(';')[0] })));
      const stats = statsFor(measured, [journey.number], `2000-01-01T${part.scheduled}`);
      const slug = stationSlug(s.name, slugs);
      return { name: s.name, time: part.scheduled, ...(slug ? { slug } : {}), ...(stats ? { stats } : {}) };
    })
    .filter(Boolean);
  const first = list[0];
  const last = list[list.length - 1];
  return {
    number: String(journey.number),
    name: `${journey.product || 'Tåg'} ${journey.number}`,
    operator: journey.operator || '',
    from: first?.name || journey.from || '',
    to: last?.name || journey.to || '',
    dep: first?.time || '',
    arr: last?.time || '',
    km,
    long,
    stops: list,
  };
}

/** Statistiken framme vid sista stationen, den som rubriken gäller. */
export function endStats(record) {
  const last = record.stops[record.stops.length - 1];
  return record.stops.length > 1 && last.stats ? last.stats : null;
}

/** Får sidan synas i sök? Först när det finns ett omdöme, annars är den tunn. */
export function isIndexable(record) {
  const s = endStats(record);
  return Boolean(s && s.n + s.x >= MIN_FOR_LABEL);
}

const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
function longDate(day) {
  const [, m, d] = String(day || '').split('-').map(Number);
  return m && d ? `${d} ${MONTHS[m - 1]}` : '';
}

/** "I tid 18 av 30" räknar högst 2 min sent som i tid, som överallt i appen. */
function stopNote(s) {
  if (!s) return '';
  if (!s.n) return 'inställt varje gång';
  const typical = s.hi < 3 ? 'oftast i tid' : s.lo === s.hi ? `oftast ${s.mid} min sent` : `oftast ${s.lo}–${s.hi} min sent`;
  return typical;
}

const BAR_LABELS = ['i tid', '3–5', '6–14', '15–29', '30+ min'];
function bars(s) {
  const top = Math.max(1, ...s.bars);
  // Texten bredvid säger samma sak, så skärmläsaren hoppar över staplarna.
  return `<div class="tag-bars" aria-hidden="true">${s.bars
    .map((n, i) => `<div><span>${n || ''}</span><i class="${!n ? 'none' : i >= 3 ? 'late' : ''}" style="height:${n ? Math.max(3, Math.round((n / top) * 48)) : 1}px"></i><small>${BAR_LABELS[i]}</small></div>`)
    .join('')}</div>`;
}

const ALERT =
  '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 4 2.5 20.5h19zM12 10v5M12 17.5v.5"/></svg>';

function trainRow(r) {
  const s = endStats(r);
  const risky = s && trainKind(s) === 'risky';
  return `<li><a href="/tag/${esc(r.number)}"><b class="time">${esc(r.dep)}</b><span><strong>${esc(r.name)}</strong><small${risky ? ' class="late"' : ''}>${
    risky ? `${ALERT} ` : ''
  }${esc(s ? trainHeadline(s, 'sv', 'arr') : 'Mäts nu')}</small></span><span class="arr">${esc(r.arr)}</span></a></li>`;
}

/** Sidan om ett tåg. `others` är fler tåg på samma sträcka. */
export function trainPage(r, others = [], claim = null) {
  const s = endStats(r);
  const route = routeSlug(r.from, r.to);
  const index = isIndexable(r);
  const verdict = s ? trainHeadline(s, 'sv', 'arr') : '';
  const risky = Boolean(s && trainKind(s) === 'risky');
  const more = others.filter((o) => o.number !== r.number);
  const from = compensationThreshold(r.long);
  const measured = r.stops.some((st) => st.stats);
  const body = `
<nav class="tag-crumbs" aria-label="Du är här"><a href="/tag">Tåg</a>${route && more.length ? ` / <a href="/tag/${route}">${esc(r.from)}–${esc(r.to)}</a>` : ''}</nav>
<h1>${esc(r.name)}</h1>
<p class="tag-lead">${esc(r.from)} ${esc(r.dep)} – ${esc(r.to)} ${esc(r.arr)}</p>
<section class="tag-card hero-card" aria-labelledby="omdome">
<h2 id="omdome">${s ? `${risky ? `${ALERT} ` : ''}${esc(verdict)}` : 'Vi mäter det här tåget'}</h2>
${
  s
    ? `<p>${esc(trainDetails(s))}</p>${s.n ? bars(s) : ''}<p class="tag-small">${s.n + s.x} ankomster till ${esc(r.to)} sedan ${longDate(s.since)}. Verkliga tider från Trafikverket. Högst 2 min sent räknas som i tid.</p>`
    : '<p>Efter fem ankomster visar vi hur sent det brukar vara framme. Under tiden kan du följa det live.</p>'
}
</section>
<p><a class="tag-button" href="/?tag=${esc(r.number)}&amp;utm_source=tagsida">Följ tåget live</a></p>
<section aria-labelledby="stationer">
<h2 id="stationer">${measured ? 'Så sent brukar det vara, station för station' : 'Stationer och tider'}</h2>
<ol class="tag-stops">${r.stops
    .map((st) => {
      const kind = st.stats ? trainKind(st.stats) : '';
      const note = stopNote(st.stats);
      return `<li><b class="time">${esc(st.time)}</b>${st.slug ? `<a href="/${esc(st.slug)}">${esc(st.name)}</a>` : `<span>${esc(st.name)}</span>`}<small${kind === 'risky' ? ' class="late"' : ''}>${esc(note)}</small></li>`;
    })
    .join('')}</ol>
</section>
<section aria-labelledby="ersattning">
<h2 id="ersattning">Om ${esc(r.name)} blir sent</h2>
<p>${
    r.long
      ? `Från ${from} min försening kan du ha rätt till 25 % av biljettpriset, från 2 timmar 50 %.`
      : `Från ${from} min försening kan du ha rätt till 50 % av biljettpriset, från 40 min 75 % och från 1 timme hela.`
  } Med periodkort blir det mindre, och bolaget avgör. Sök inom två månader.${claim ? ` <a href="${esc(claim.url)}" rel="noopener">${claim.name ? `Så söker du hos ${esc(claim.name)}` : 'Så söker du'}</a>` : ''}</p>
</section>${
    more.length
      ? `
<section aria-labelledby="fler">
<h2 id="fler">Fler tåg ${esc(r.from)}–${esc(r.to)}</h2>
<ul class="tag-list">${nearest(more, r.dep, 6).map(trainRow).join('')}</ul>
${route ? `<p class="tag-more"><a href="/tag/${route}">Alla tåg på sträckan</a></p>` : ''}
</section>`
      : ''
  }`;
  return {
    status: 200,
    index,
    path: `/tag/${r.number}`,
    title: `${r.name} ${r.from}–${r.to}: hur sent brukar det vara? | alltid i tid`,
    description: s
      ? `${verdict}. ${trainDetails(s)} ${r.name} från ${r.from} ${r.dep}, framme i ${r.to} ${r.arr}.`.replace(/\s+/g, ' ').slice(0, 300)
      : `${r.name} från ${r.from} ${r.dep}, framme i ${r.to} ${r.arr}. Stationer, tider och hur sent tåget brukar vara.`,
    body,
  };
}

const minutes = (t) => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
/** De tåg som går närmast i tid, i tidsordning. */
function nearest(list, dep, n) {
  return [...list]
    .sort((a, b) => Math.abs(minutes(a.dep) - minutes(dep)) - Math.abs(minutes(b.dep) - minutes(dep)))
    .slice(0, n)
    .sort((a, b) => minutes(a.dep) - minutes(b.dep));
}

/** Sidan om en sträcka: tågen i tidsordning, och hur stor del som kom fram i tid. */
export function routePage(slug, trains, back = 0) {
  const list = [...trains].sort((a, b) => minutes(a.dep) - minutes(b.dep));
  const { from, to } = list[0];
  let n = 0;
  let onTime = 0;
  for (const r of list) {
    const s = endStats(r);
    n += s.n + s.x;
    onTime += s.n - s.late;
  }
  const pct = Math.round((onTime / n) * 100);
  const share = (r) => {
    const s = endStats(r);
    return (s.n - s.late) / (s.n + s.x);
  };
  const best = [...list].sort((a, b) => share(b) - share(a))[0];
  const reverse = routeSlug(to, from);
  const body = `
<nav class="tag-crumbs" aria-label="Du är här"><a href="/tag">Tåg</a></nav>
<h1>Tåg ${esc(from)}–${esc(to)}</h1>
<section class="tag-card hero-card" aria-labelledby="omdome">
<h2 id="omdome">${pct} % kommer fram i tid</h2>
<p>Tryggast i mätningen: <a href="/tag/${esc(best.number)}">${esc(best.name)} ${esc(best.dep)}</a>, i tid ${endStats(best).n - endStats(best).late} av ${endStats(best).n + endStats(best).x} gånger.</p>
<p class="tag-small">${n} ankomster till ${esc(to)}. Verkliga tider från Trafikverket. Högst 2 min sent räknas som i tid, inställt räknas inte som i tid.</p>
</section>
<section aria-labelledby="tagen">
<h2 id="tagen">Tågen och hur sent de brukar vara</h2>
<ul class="tag-list">${list.map(trainRow).join('')}</ul>
</section>${back ? `\n<p class="tag-more"><a href="/tag/${reverse}">Tåg ${esc(to)}–${esc(from)}</a></p>` : ''}`;
  return {
    status: 200,
    index: list.length >= MIN_ROUTE_TRAINS,
    path: `/tag/${slug}`,
    title: `Tåg ${from}–${to}: vilka brukar vara sena? | alltid i tid`,
    description: `${pct} % av tågen från ${from} kommer fram till ${to} i tid. Se hur sent varje avgång brukar vara, och vilken som är tryggast.`,
    body,
  };
}

const form = `<form class="tag-form" action="/tag" method="get"><label for="nr">Tågnummer</label><div><input id="nr" name="nr" inputmode="numeric" pattern="[0-9]{1,6}" maxlength="6" required placeholder="T.ex. 535" autocomplete="off"><button type="submit">Visa tåget</button></div></form>`;

/** Startsidan för tågen: sök på nummer, och sträckorna med mätningar. `routes`: { slug, from, to, n }. */
export function indexPage(routes = []) {
  const list = [...routes].sort((a, b) => a.from.localeCompare(b.from, 'sv') || a.to.localeCompare(b.to, 'sv'));
  return {
    status: 200,
    index: list.length > 0,
    path: '/tag',
    title: 'Hur sent brukar tåget vara? | alltid i tid',
    description: 'Sök på tågnumret och se hur sent tåget brukar vara framme, station för station. Verkliga tider från Trafikverket, för alla tåg i Sverige.',
    body: `
<h1>Hur sent brukar tåget vara?</h1>
<p class="tag-lead">Vissa tåg är alltid sex minuter sena. Andra går i tid tills de är en timme sena. Kolla ditt innan du bokar bytet.</p>
${form}
${
  list.length
    ? `<section aria-labelledby="strackor"><h2 id="strackor">Sträckor</h2><ul class="tag-list tag-routes">${list
        .map((r) => `<li><a href="/tag/${esc(r.slug)}"><span><strong>${esc(r.from)}–${esc(r.to)}</strong></span><span class="arr">${r.n} tåg</span></a></li>`)
        .join('')}</ul></section>`
    : ''
}`,
  };
}

/** Tåget eller sträckan finns inte, eller går inte att hämta just nu. */
export function missingPage(kind, key = '', later = false) {
  const what = kind === 'train' ? `tåg ${key}` : 'sträckan';
  return {
    status: later ? 503 : 404,
    index: false,
    path: '/tag',
    title: later ? 'Försök igen om en stund | alltid i tid' : 'Hittar inte tåget | alltid i tid',
    description: 'Sök på tågnumret och se hur sent tåget brukar vara framme.',
    body: `
<h1>${later ? 'Vi når inte tågen just nu' : `Hittar inte ${esc(what)}`}</h1>
<p class="tag-lead">${later ? 'Försök igen om en stund, eller sök på ett annat nummer.' : kind === 'train' ? 'Det går inte i dag. Kontrollera numret på biljetten.' : 'Sök på tågnumret, det står på biljetten.'}</p>
${form}`,
  };
}

/** Lägger sidans innehåll i mallen (app/tag/page.tsx): titel, beskrivning, robots, och utan appens skript. */
export function fillShell(html, page) {
  const url = `${SITE}${page.path}`;
  // Funktioner som ersättning, så att "$" i texten aldrig tolkas.
  const meta = (attr, key, value) => (s) => s.replace(new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`), (_, a, b) => `${a}${esc(value)}${b}`);
  const steps = [
    // Temat behövs före första ritningen. Resten är appens, och sidan klarar sig utan.
    (s) => s.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/g, (all, code) => (code.includes('alltiditid:tema') && code.length < 600 ? all : '')),
    (s) => s.replace(/<link\b[^>]*\bas="script"[^>]*>/g, ''),
    (s) => s.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(page.title)}</title>`),
    meta('name', 'description', page.description),
    meta('name', 'robots', page.index ? 'index, follow' : 'noindex, follow'),
    meta('property', 'og:title', page.title.replace(' | alltid i tid', '')),
    meta('property', 'og:description', page.description),
    meta('property', 'og:url', url),
    meta('name', 'twitter:title', page.title.replace(' | alltid i tid', '')),
    meta('name', 'twitter:description', page.description),
    (s) => (page.index ? s.replace('</head>', () => `<link rel="canonical" href="${esc(url)}"/></head>`) : s),
    (s) => s.replace(/<div id="tag-innehall">[\s\S]*?<\/div>/, () => `<div id="tag-innehall">${page.body}</div>`),
  ];
  return steps.reduce((s, step) => step(s), html);
}

/** Sitemapen för tågen: bara sidor som får synas i sök. */
export function trainSitemap(numbers, routes) {
  const paths = [...(routes.length ? ['/tag'] : []), ...routes.map((r) => `/tag/${r.slug}`), ...numbers.map((n) => `/tag/${n}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `<url><loc>${SITE}${esc(p)}</loc></url>`).join('\n')}\n</urlset>\n`;
}
