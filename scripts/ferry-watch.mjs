// Bevakar rederiernas tidtabellssidor för utlandsfärjorna i lib/swedishFerries.mjs.
//
//   node scripts/ferry-watch.mjs <mapp för ögonblicksbilder> <rapportfil>
//
// Från varje sida sparas bara raderna med klockslag eller datum (till exempel "16.00",
// "24/12 2026", "Avgång 21/6"), så att erbjudanden och bilder som byts inte larmar. Skiljer sig
// raderna från förra ögonblicksbilden skrivs ändringen till rapportfilen (Markdown) och den nya
// bilden sparas. Körs av .github/workflows/farjetider.yml en gång om dagen.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

export const SOURCES = [
  { id: 'viking-helsingfors', name: 'Viking Line Stockholm–Helsingfors', url: 'https://www.vikingline.se/tidtabeller-anslutningar/tidtabeller/stockholm-helsingfors/' },
  { id: 'viking-abo', name: 'Viking Line Stockholm–Åbo', url: 'https://www.vikingline.se/tidtabeller-anslutningar/tidtabeller/stockholm-abo/' },
  { id: 'viking-aland', name: 'Viking Line Stockholm–Åland', url: 'https://www.vikingline.se/tidtabeller-anslutningar/tidtabeller/stockholm-aland/' },
  { id: 'viking-tallinn', name: 'Viking Line Stockholm–Tallinn', url: 'https://www.vikingline.se/tidtabeller-anslutningar/tidtabeller/stockholm-tallinn/' },
  { id: 'birka', name: 'Birka Gotland', url: 'https://www.vikingline.se/tidtabeller-anslutningar/tidtabeller/birka-gotland/' },
  { id: 'viking-uppehall', name: 'Viking Line planerade uppehåll', url: 'https://www.vikingline.se/tidtabeller-anslutningar/planerade-uppehall-och-trafikavvikelser/' },
  { id: 'tallink-pdf', name: 'Tallink Silja tidtabell 2026 (PDF)', url: 'https://image.tallink.com/image/upload/cargo/terms-and-conditions/timetables-cargo-2026.pdf', binary: true },
  { id: 'tallink-pdf-2027', name: 'Tallink Silja tidtabell 2027 (PDF)', url: 'https://image.tallink.com/image/upload/cargo/terms-and-conditions/timetables-cargo-2027.pdf', binary: true, optional: true },
  { id: 'finnlines', name: 'Finnlines Kapellskär–Nådendal', url: 'https://www.finnlines.com/routes/naantali-kapellskar/' },
  { id: 'finnlines-andringar', name: 'Finnlines tidtabellsändringar', url: 'https://www.finnlines.com/passengers/routes/timetable-changes-kapellskar-langnas-naantali-2/' },
  { id: 'eckero', name: 'Eckerö Linjen Grisslehamn–Eckerö', url: 'https://www.eckerolinjen.se/turlista' },
];

const TIME_OR_DATE = /\b\d{1,2}[.:]\d{2}\b|\b\d{1,2}\/\d{1,2}\b|\b\d{1,2}\.\d{1,2}\.\d{2,4}\b|\b(19|20)\d{2}\b/;

/** Synlig text ur HTML, en rad per block, bara rader med klockslag eller datum. */
export function timetableLines(html) {
  // Bara sidans huvudinnehåll när det finns: menyernas kryssningserbjudanden ska inte larma.
  const all = String(html || '');
  const main = all.match(/<main[\s>][\s\S]*?<\/main>/i);
  const text = (main ? main[0] : all)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d|\/section)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&ndash;/g, '–')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&\w+;/g, ' ');
  const seen = new Set();
  const lines = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    // Copyright-året och liknande ensamma årtal larmar inte.
    if (!line || line.length > 400 || !TIME_OR_DATE.test(line) || /©|copyright|cookie/i.test(line)) continue;
    if (seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines;
}

/** Rader som tillkommit (+) och försvunnit (−). */
export function lineDiff(before, after) {
  const a = new Set(before);
  const b = new Set(after);
  return { added: after.filter((l) => !a.has(l)), removed: before.filter((l) => !b.has(l)) };
}

async function fetchSource(src) {
  const res = await fetch(src.url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'alltiditid.se tidtabellsbevakning (+https://alltiditid.se)', Accept: src.binary ? 'application/pdf,*/*' : 'text/html,*/*' },
    signal: AbortSignal.timeout(30000),
  });
  if (res.status === 404 && src.optional) return { missing: true };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (src.binary) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { lines: [`sha256 ${createHash('sha256').update(buf).digest('hex')}`, `${buf.length} byte`] };
  }
  return { lines: timetableLines(await res.text()) };
}

async function main() {
  const [dir, reportFile] = process.argv.slice(2);
  if (!dir || !reportFile) {
    console.error('Användning: node scripts/ferry-watch.mjs <mapp> <rapportfil>');
    process.exit(2);
  }
  await mkdir(dir, { recursive: true });
  const changes = [];
  const failures = [];
  for (const src of SOURCES) {
    const file = path.join(dir, `${src.id}.txt`);
    let before = null;
    try {
      before = (await readFile(file, 'utf8')).split('\n').filter(Boolean);
    } catch {
      before = null;
    }
    let got;
    try {
      got = await fetchSource(src);
    } catch (err) {
      failures.push(`- ${src.name}: kunde inte läsas (${err.message}). ${src.url}`);
      continue;
    }
    const after = got.missing ? ['saknas'] : got.lines;
    if (!after.length) {
      failures.push(`- ${src.name}: inga tider hittades på sidan (har den bytt utseende?). ${src.url}`);
      continue;
    }
    await writeFile(file, `${after.join('\n')}\n`);
    if (before === null) continue; // Första körningen: bara ögonblicksbild.
    const { added, removed } = lineDiff(before, after);
    if (!added.length && !removed.length) continue;
    const show = (sign, list) => list.slice(0, 40).map((l) => `${sign} ${l}`).join('\n');
    changes.push(
      [`### ${src.name}`, src.url, '', '```diff', show('+', added), show('-', removed), '```'].filter((l) => l !== '').join('\n')
    );
  }
  const parts = [];
  if (changes.length) parts.push('## Ändrat sedan förra koll', '', changes.join('\n\n'));
  if (failures.length) parts.push('## Kunde inte kollas', '', failures.join('\n'));
  await writeFile(reportFile, parts.join('\n\n'));
  console.log(changes.length ? `${changes.length} sidor ändrade` : 'Inga ändringar');
  if (failures.length) console.log(failures.join('\n'));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
