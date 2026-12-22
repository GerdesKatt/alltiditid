import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dispatchRequest, wake } from '../workers/vackning/index.mjs';

test('vackning: anropet startar Övervakning på main', async () => {
  const req = dispatchRequest('tok');
  assert.equal(req.method, 'POST');
  assert.equal(req.url, 'https://api.github.com/repos/GerdesKatt/alltiditid/actions/workflows/overvakning.yml/dispatches');
  assert.equal(req.headers.get('Authorization'), 'Bearer tok');
  assert.ok(req.headers.get('User-Agent'));
  assert.deepEqual(await req.json(), { ref: 'main' });
});

test('vackning: utan nyckel blir det fel', () => {
  assert.throws(() => dispatchRequest(''), /GH_TOKEN/);
});

test('vackning: 204 är ok, annat ger fel', async () => {
  assert.equal(await wake({ GH_TOKEN: 't' }, async () => new Response(null, { status: 204 })), true);
  await assert.rejects(wake({ GH_TOKEN: 't' }, async () => new Response('Bad credentials', { status: 401 })), /401/);
});
