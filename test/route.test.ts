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

test("vidIQ's Learn, Subscribers, Plans and coach pages have their own links", () => {
  for (const page of ['subscribers', 'plans', 'learn', 'coach-matching']) assert.deepEqual(parseRoute('#/' + page + (page === 'coach-matching' ? '/directory' : '')), { route: { page } }, page);
  assert.deepEqual(parseRoute('#/plans?step=plans'), { route: { page: 'plans', step: 'plans' } });
  assert.deepEqual(parseRoute('#/learn/c1'), { route: { page: 'learn', course: 'c1' } });
  assert.deepEqual(parseRoute('#/learn/c1/l1'), { route: { page: 'learn', course: 'c1', lesson: 'l1' } });
  assert.deepEqual(parseRoute('#/coach-matching/results/x1'), { route: { page: 'coach-matching', coach: 'x1' } });
});

test('pages vidIQ closes on the Free plan lead to Plans, and Instagram onboarding to Feed, as on vidIQ', () => {
  for (const path of ['coaching', '1on1-coaching', 'coach-matching', 'coach-matching/landing']) assert.deepEqual(parseRoute('#/' + path), { route: { page: 'plans' }, redirect: '#/plans' }, path);
  for (const path of ['onboarding/instagram-connect', 'onboarding/instagram-analyzing']) assert.deepEqual(parseRoute('#/' + path), { route: { page: 'feed' }, redirect: '#/feed' }, path);
});

test("Account Settings has vidIQ's five tabs; the bare link is My Account", () => {
  assert.deepEqual(parseRoute('#/settings'), { route: { page: 'settings' } });
  for (const tab of ['my-account', 'plans', 'apps-extras', 'email-preferences', 'mcp']) assert.deepEqual(parseRoute('#/settings/' + tab), { route: { page: 'settings', tab } }, tab);
  // vidIQ sends accounts without a team or admin rights to My Account (admin seen live 2026-12-20).
  for (const gone of ['admin', 'team', 'nope', 'toString']) assert.deepEqual(parseRoute('#/settings/' + gone), { route: { page: 'settings' }, redirect: '#/settings' }, gone);
});

test('vidIQ pages that only lead to the Feed do so here too', () => {
  for (const path of ['boost', 'refer-a-friend', 'dashboard', 'mcn', 'onboarding', 'welcome']) assert.deepEqual(parseRoute('#/' + path), { route: { page: 'feed' }, redirect: '#/feed' }, path);
  assert.deepEqual(parseRoute('#/affiliates'), { route: { page: 'affiliates' } });
});
