/**
 * Titel och förhandstext för en Hämta-länk (/hamta?tag=537&datum=…&till=Lu&n=Lund%20C).
 * Länkförhandsvisare kör inget JavaScript och cachar per adress, därför skrivs namnet in
 * på servern (functions/_middleware.js) och aldrig något klockslag.
 */
export function pickupMeta(url) {
  const tag = (url.searchParams.get('tag') || '').trim();
  if (!/^\d{1,6}$/.test(tag)) return null;
  const station = (url.searchParams.get('n') || '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const where = station ? ` vid ${station}` : '';
  return {
    title: `Hämta${where} | alltid i tid`,
    ogTitle: `Hämta${where}: tåg ${tag} live`,
    description: `När tåget är framme${station ? ` i ${station}` : ''} och när du ska åka. Utan app, utan konto.`,
  };
}
