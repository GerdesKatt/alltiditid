// Sidorna per tåg och sträcka: /tag, /tag/535, /tag/stockholm-c-malmo-c och /tag/sitemap.xml.
import { handleTrainPages } from '../api/trafik.js';

export async function onRequest(context) {
  return await handleTrainPages(context);
}
