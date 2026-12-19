import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute } from '../web/src/route.ts';

test('old Outliers and Keywords links redirect to their Research tabs', () => {
  assert.deepEqual(parseRoute('#/outliers'), { route: { page: 'research', tab: 'videos' }, redirect: '#/research/videos' });
  assert.deepEqual(parseRoute('#/keywords'), { route: { page: 'research', tab: 'keywords' }, redirect: '#/research/keywords' });
});

test('an empty, bare or unknown link opens Research on the For You tab, as vidIQ does (it costs no credits)', () => {
  for (const hash of ['', '#', '#/', '#/research', '#/nope', '#/research/nope', '#/constructor', '#/__proto__', '#/research/toString']) {
    assert.deepEqual(parseRoute(hash), { route: { page: 'research', tab: 'for-you' }, redirect: '#/research/for-you' }, hash);
  }
});

test('each Research tab has its own link', () => {
  for (const tab of ['for-you', 'keywords', 'videos', 'shorts', 'channels', 'thumbnails']) {
    assert.deepEqual(parseRoute('#/research/' + tab), { route: { page: 'research', tab } }, tab);
  }
});

test('the other pages open by their own link, with no redirect', () => {
  for (const page of ['chat', 'feed', 'optimize', 'race-to-4k', 'competitors', 'most-viewed', 'settings', 'channel-settings']) {
    assert.deepEqual(parseRoute('#/' + page), { route: { page } }, page);
  }
});

test('Similar thumbnails of a video is its own page', () => {
  assert.deepEqual(parseRoute('#/research/thumbnails?similar=MzwYKfSxToU'), { route: { page: 'research', tab: 'thumbnails', similar: 'MzwYKfSxToU' } });
});

test('a Research link can carry the search term', () => {
  assert.deepEqual(parseRoute('#/research/keywords?q=claude%20code'), { route: { page: 'research', tab: 'keywords', q: 'claude code' } });
  assert.deepEqual(parseRoute('#/research/keywords?q='), { route: { page: 'research', tab: 'keywords' } });
});
