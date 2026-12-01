import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBadQueryMemo, tvQueryLabel } from '../lib/tvQuery.mjs';

test('tvQueryLabel: objekttyp och schemaversion ur frågan', () => {
  const body = '<REQUEST><LOGIN authenticationkey="x" /><QUERY objecttype="RoadCondition" schemaversion="1.2" limit="10"><FILTER /></QUERY></REQUEST>';
  assert.equal(tvQueryLabel(body), 'RoadCondition 1.2');
});

test('tvQueryLabel: två olika frågor i samma anrop', () => {
  const body =
    '<REQUEST><QUERY objecttype="TrainAnnouncement" schemaversion="1.9"></QUERY><QUERY objecttype="TrainStation" schemaversion="1.0"></QUERY><QUERY objecttype="TrainStation" schemaversion="1.0"></QUERY></REQUEST>';
  assert.equal(tvQueryLabel(body), 'TrainAnnouncement 1.9, TrainStation 1.0');
});

test('tvQueryLabel: inget att hämta ger tom sträng', () => {
  assert.equal(tvQueryLabel(undefined), '');
  assert.equal(tvQueryLabel('<REQUEST />'), '');
  assert.equal(tvQueryLabel('<QUERY objecttype="Camera" limit="1" />'), 'Camera');
});

test('createBadQueryMemo: en avvisad fråga skickas inte om förrän tiden gått', () => {
  const memo = createBadQueryMemo(1000);
  assert.equal(memo.isBad('q', 0), false);
  memo.mark('q', 0);
  assert.equal(memo.isBad('q', 999), true);
  assert.equal(memo.isBad('other', 999), false);
  assert.equal(memo.isBad('q', 1000), false);
  assert.equal(memo.size(), 0);
});

test('createBadQueryMemo: växer inte över taket', () => {
  const memo = createBadQueryMemo(1000, 3);
  for (const q of ['a', 'b', 'c', 'd']) memo.mark(q, 0);
  assert.equal(memo.size(), 3);
  assert.equal(memo.isBad('a', 1), false);
  assert.equal(memo.isBad('d', 1), true);
});
