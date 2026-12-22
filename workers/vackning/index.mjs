/**
 * Väckarklocka för övervakningen. GitHub skjuter upp eller hoppar över schemalagda
 * körningar (i dec 2026 ibland bara 3 om dygnet i stället för 48), så den här lilla
 * Cloudflare-workern startar Actions-flödet "Övervakning" var 30:e minut i stället.
 * Den gör inget annat: själva kontrollen och larmen ligger kvar i GitHub Actions.
 *
 * Hemlighet i Cloudflare: GH_TOKEN, en finkornig GitHub-nyckel med bara
 * "Actions: Read and write" på GerdesKatt/alltiditid. Schema: "7,37 * * * *".
 */

export const REPO = 'GerdesKatt/alltiditid';
export const WORKFLOW = 'overvakning.yml';

/** Anropet som startar flödet. Ren funktion, testad i test/vackning.test.mjs. */
export function dispatchRequest(token, repo = REPO, workflow = WORKFLOW) {
  if (!token) throw new Error('GH_TOKEN saknas');
  return new Request(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'alltiditid-vackning',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ref: 'main' }),
  });
}

/** Startar flödet. GitHub svarar 204 när det gick bra. */
export async function wake(env, fetcher = fetch) {
  const res = await fetcher(dispatchRequest(env.GH_TOKEN));
  if (res.status !== 204) {
    const text = await res.text().catch(() => '');
    throw new Error(`GitHub svarade ${res.status}: ${text.slice(0, 200)}`);
  }
  return true;
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(wake(env));
  },
  // Öppnas workern i webbläsaren startas en körning direkt, så att det går att prova.
  async fetch(_request, env) {
    try {
      await wake(env);
      return new Response('Övervakningen startad.\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    } catch (err) {
      return new Response(`Fel: ${err.message}\n`, { status: 502, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  },
};
