import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

// Google kör JavaScript och hämtar tavlan när den läser en hållplats- eller flygsida.
// Var hela /api/ stängt fick Google bara "Tavlan gick inte att hämta just nu." och
// märkte sidan som mjuk 404. Därför är läsningen som sidorna själva gör öppen, medan
// allt som skriver (event, feedback, waitlist) och tunga sökningar stannar stängt.
// Svaren från /api/ har X-Robots-Tag: noindex (functions/_middleware.js), så de hamnar
// aldrig i sökresultaten.
const API_READS_FOR_RENDERING = [
  'departures',
  'board',
  'flights',
  'waittimes',
  'queueforecast',
  'trivia',
  'punctuality',
  'rain',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', ...API_READS_FOR_RENDERING.map((a) => `/api/trafik?action=${a}&`)],
        disallow: ['/api/', '/statistik'],
      },
    ],
    // Tågens sitemap görs av functions/tag/[[path]].js, eftersom tågnumren inte är kända vid bygget.
    sitemap: ['https://alltiditid.se/sitemap.xml', 'https://alltiditid.se/tag/sitemap.xml'],
  };
}
