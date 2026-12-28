import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditLink, blueprintLink, calendarLink, competitorsLink, draftLink, channelsLink, keywordsLink, parseRoute, remixLink, reportLink, reviewLink, ideaLink, scriptLink, videoLink } from '../web/src/route.ts';

test('old Outliers and Keywords links redirect to their Research tabs', () => {
  assert.deepEqual(parseRoute('#/outliers'), { route: { page: 'research', tab: 'videos' }, redirect: '#/research/videos' });
  assert.deepEqual(parseRoute('#/keywords'), { route: { page: 'research', tab: 'keywords' }, redirect: '#/research/keywords' });
});

test('an empty or unknown link opens the Feed, the home page', () => {
  for (const hash of ['', '#', '#/', '#/nope', '#/constructor', '#/__proto__']) {
    assert.deepEqual(parseRoute(hash), { route: { page: 'feed' }, redirect: '#/feed' }, hash);
  }
});

test('Research without a tab, or with an unknown one, opens on For You', () => {
  for (const hash of ['#/research', '#/research/nope', '#/research/toString']) {
    assert.deepEqual(parseRoute(hash), { route: { page: 'research', tab: 'for-you' }, redirect: '#/research/for-you' }, hash);
  }
});

test('each Research tab has its own link', () => {
  for (const tab of ['for-you', 'keywords', 'videos', 'shorts', 'channels', 'thumbnails']) {
    assert.deepEqual(parseRoute('#/research/' + tab), { route: { page: 'research', tab } }, tab);
  }
});

test('the other pages open by their own link, with no redirect', () => {
  for (const page of ['chat', 'feed', 'optimize', 'milestones', 'calendar', 'best-time', 'audit', 'analysis', 'year', 'competitors', 'most-viewed', 'ideas', 'title-generator', 'script-writer', 'reports', 'reviews', 'settings', 'channel-settings', 'extension']) {
    assert.deepEqual(parseRoute('#/' + page), { route: { page } }, page);
  }
});

test('the old link to Race to 4K opens Milestones', () => {
  assert.deepEqual(parseRoute('#/race-to-4k'), { route: { page: 'milestones' }, redirect: '#/milestones' });
});

test('Optimize can open with one of my videos', () => {
  assert.deepEqual(parseRoute(videoLink('MzwYKfSxToU')), { route: { page: 'optimize', video: 'MzwYKfSxToU' } });
  assert.deepEqual(parseRoute('#/optimize?video=../x'), { route: { page: 'optimize' } });
});

test('the channel audit can open for another channel, or with one of my videos', () => {
  assert.deepEqual(parseRoute(auditLink({})), { route: { page: 'audit' } });
  assert.deepEqual(parseRoute(auditLink({ channel: 'https://youtube.com/@other?a=1&b=2' })), { route: { page: 'audit', channel: 'https://youtube.com/@other?a=1&b=2' } });
  assert.deepEqual(parseRoute(auditLink({ video: 'MzwYKfSxToU' })), { route: { page: 'audit', video: 'MzwYKfSxToU' } });
  assert.deepEqual(parseRoute('#/audit?video=../x'), { route: { page: 'audit' } });
});

test('Competitors can open with a channel to add, or with one compared', () => {
  assert.deepEqual(parseRoute(competitorsLink({ add: 'https://youtube.com/@other?a=1&b=2' })), { route: { page: 'competitors', add: 'https://youtube.com/@other?a=1&b=2' } });
  assert.deepEqual(parseRoute('#/competitors?add=@other'), { route: { page: 'competitors', add: '@other' } });
  assert.deepEqual(parseRoute(competitorsLink({ versus: 'UC' + 'a'.repeat(22) })), { route: { page: 'competitors', versus: 'UC' + 'a'.repeat(22) } });
  assert.deepEqual(parseRoute('#/competitors?versus=../x&add=%20'), { route: { page: 'competitors' } });
  assert.equal(competitorsLink({}), '#/competitors');
});

test('the Title Generator can start from a video', () => {
  assert.deepEqual(parseRoute(remixLink('MzwYKfSxToU')), { route: { page: 'title-generator', remix: 'MzwYKfSxToU' } });
  assert.deepEqual(parseRoute('#/title-generator?remix=../x'), { route: { page: 'title-generator' } });
});

test('the Script Writer can open one script', () => {
  assert.deepEqual(parseRoute(scriptLink(12)), { route: { page: 'script-writer', script: 12 } });
  assert.deepEqual(parseRoute('#/script-writer?script=x'), { route: { page: 'script-writer' } });
  const start = { idea: 'Agents & me: 100%?\nShows it #live', type: 'short', phrase: 'ai agents' } as const;
  for (const page of ['title-generator', 'script-writer'] as const) assert.deepEqual(parseRoute(ideaLink(page, start)), { route: { page, start } });
  assert.deepEqual(parseRoute('#/title-generator?idea=x&type=y'), { route: { page: 'title-generator', start: { idea: 'x', type: 'long', phrase: '' } } });
  assert.deepEqual(parseRoute('#/script-writer?idea=+'), { route: { page: 'script-writer' } });
});

test('Similar thumbnails of a video is its own page', () => {
  assert.deepEqual(parseRoute('#/research/thumbnails?similar=MzwYKfSxToU'), { route: { page: 'research', tab: 'thumbnails', similar: 'MzwYKfSxToU' } });
});

test('a Research link can carry the search term', () => {
  assert.deepEqual(parseRoute('#/research/keywords?q=claude%20code'), { route: { page: 'research', tab: 'keywords', q: 'claude code' } });
  assert.deepEqual(parseRoute('#/research/keywords?q='), { route: { page: 'research', tab: 'keywords' } });
});

test('a Keywords link can carry several keywords, so a reload keeps them', () => {
  assert.deepEqual(parseRoute('#/research/keywords?terms=Claude%20code&terms=ai%20agents&terms=claude%20code'),
    { route: { page: 'research', tab: 'keywords', terms: ['claude code', 'ai agents'] } });
  assert.deepEqual(parseRoute('#/research/keywords?terms='), { route: { page: 'research', tab: 'keywords' } });
  assert.deepEqual(parseRoute('#/research/videos?terms=a'), { route: { page: 'research', tab: 'videos' } }); // the other tabs take one phrase
  assert.equal(keywordsLink(['claude code', 'c & a']), '#/research/keywords?terms=claude%20code&terms=c%20%26%20a');
  assert.equal(keywordsLink([]), '#/research/keywords');
});

test('Breakout channels have their own link, which keeps the phrase and only works on Channels', () => {
  assert.deepEqual(parseRoute('#/research/channels?view=breakout'), { route: { page: 'research', tab: 'channels', breakout: true } });
  assert.deepEqual(parseRoute('#/research/channels?view=breakout&q=ai%20agents'), { route: { page: 'research', tab: 'channels', q: 'ai agents', breakout: true } });
  assert.deepEqual(parseRoute('#/research/videos?view=breakout'), { route: { page: 'research', tab: 'videos' } });
  assert.deepEqual([channelsLink(undefined, true), channelsLink('c & a', true), channelsLink('c & a', false), channelsLink(undefined, false)],
    ['#/research/channels?view=breakout', '#/research/channels?view=breakout&q=c%20%26%20a', '#/research/channels?q=c%20%26%20a', '#/research/channels']);
});

test('links to pages that are gone open the Feed', () => {
  for (const path of ['plans', 'plans?step=plans', 'learn', 'learn/c1', 'learn/c1/l1', 'subscribers', 'affiliates', 'coaching', '1on1-coaching', 'coach-matching', 'coach-matching/directory', 'coach-matching/results/x1',
    'settings/mcp', 'settings/plans', 'boost', 'refer-a-friend', 'dashboard', 'onboarding', 'welcome']) {
    assert.deepEqual(parseRoute('#/' + path), { route: { page: 'feed' }, redirect: '#/feed' }, path);
  }
});

test('Account Settings is one page; links to its old tabs open it', () => {
  for (const tab of ['my-account', 'apps-extras', 'email-preferences', 'team', 'nope', 'toString']) {
    assert.deepEqual(parseRoute('#/settings/' + tab), { route: { page: 'settings' }, redirect: '#/settings' }, tab);
  }
});

test('Optimize has its own links for the drafts, one draft and a new one', () => {
  assert.deepEqual(parseRoute('#/optimize?view=drafts'), { route: { page: 'optimize', drafts: true } });
  assert.deepEqual(parseRoute(draftLink(12)), { route: { page: 'optimize', drafts: true, draft: 12 } });
  assert.deepEqual(parseRoute(draftLink('new')), { route: { page: 'optimize', drafts: true, draft: 'new' } });
  for (const id of ['x', '-1', '1e3', '']) assert.deepEqual(parseRoute('#/optimize?draft=' + id), { route: { page: 'optimize' } }, id);
});

test('a Calendar link keeps the view and the day, also with a video or draft open over it', () => {
  assert.equal(calendarLink({}), '#/calendar');
  for (const to of [{ view: 'week' as const, day: '2026-12-24' }, { view: 'board' as const, draft: 'new' as const }, { day: '2026-12-01', video: 'MzwYKfSxToU' }, { day: '2026-12-01', draft: 12 }]) {
    assert.deepEqual(parseRoute(calendarLink(to)), { route: { page: 'calendar', ...to } });
  }
  assert.deepEqual(parseRoute('#/calendar?view=year&day=2026-02-31&draft=x'), { route: { page: 'calendar' } });
});

test('each scheduled report has an address', () => {
  assert.deepEqual(parseRoute(reportLink(7)), { route: { page: 'reports', report: 7 } });
  assert.deepEqual(parseRoute('#/reports?report=x'), { route: { page: 'reports' } });
  assert.deepEqual(parseRoute(reviewLink(7)), { route: { page: 'reviews', review: 7 } });
  assert.deepEqual(parseRoute('#/reviews?review=x'), { route: { page: 'reviews' } });
});

test('Create has an address, and so has each blueprint', () => {
  assert.deepEqual(parseRoute('#/create'), { route: { page: 'create' } });
  assert.deepEqual(parseRoute(blueprintLink(12)), { route: { page: 'create', blueprint: 12 } });
  assert.deepEqual(parseRoute('#/create?blueprint=x'), { route: { page: 'create' } });
});
