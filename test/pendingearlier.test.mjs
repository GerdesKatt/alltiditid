import test from 'node:test';
import assert from 'node:assert/strict';

const { pendingEarlierFor } = await import('../lib/lineFormat.ts');

const dep = (id, extra) => ({ id, line: 'Västtågen 63782', operator: 'Västtrafik', destination: 'Uddevalla C', scheduledTime: '20:22', estimatedTime: '', transportMode: 'train', ...extra });

test('Din avgång säger att en tidigare tur mot samma ort väntar på ny tid', () => {
  const list = [dep('a', { pending: true }), dep('b', { line: 'Västtågen 63784', destination: 'Uddevalla central', scheduledTime: '21:10' })];
  assert.equal(pendingEarlierFor('b', list)?.id, 'a');
});

test('ingen notis för annan ort, inställd tur eller när valet står först', () => {
  assert.equal(pendingEarlierFor('b', [dep('a', { pending: true, destination: 'Ytterby' }), dep('b')]), null);
  assert.equal(pendingEarlierFor('b', [dep('a', { pending: true, status: 'cancelled' }), dep('b')]), null);
  assert.equal(pendingEarlierFor('a', [dep('a'), dep('b', { pending: true })]), null);
});
