import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z';
const rival = fakeChannel(2, '@rival');
const video = fakeVideo(rival, '2026-12-16T00:00:00Z', { views: 9_000, likes: 200 });
const VIDEO = video.id;

/** An app whose database still has what the old vidIQ connection left there. */
async function app(t: { after: (fn: () => unknown) => void }) {
  const youtube = fakeYouTube([rival], [video], { all: [video], 28: [], 24: [] });
  const h = await startTestApp({ now: NOW, env: { ...TEST_ENV, TOKEN_KEY: 'a-test-token-key-that-is-long-enough-123' }, fixtures: (url, init) => (url.pathname === '/youtube/v3/search'
    ? { items: [{ id: { videoId: video.id, channelId: rival.id }, snippet: { channelId: rival.id } }] } : youtube(url, init)) });
  t.after(h.close);
  await h.app.store.run(`INSERT INTO vidiq_connection (id, client_id, access_token, refresh_token, expires_at, connected_at) VALUES (1, 'c', 'sealed', 'sealed', $1, $1)`, [NOW]);
  return h;
}

// The harness fails every test file whose server asked vidiq.com for anything; this one walks through all pages and jobs.
test('an old vidIQ connection left in the database is never used, and its stored scores stay hidden', async (t) => {
  const h = await app(t);
  await h.send('POST', '/api/channels', { input: rival.id });
  await h.send('POST', '/api/settings/topics', { topics: ['AI'] });
  await h.send('POST', '/api/keywords/saved', { keyword: 'old one' });
  await h.app.store.run('UPDATE saved_keywords SET score = $1', [JSON.stringify({ keyword: 'old one', source: 'vidiq', overall: 70.8, rare: false, demand: 5, updatedAt: NOW })]);
  for (const job of ['hourly', 'daily', 'for-you'] as const) await h.app.jobs.run(job);
  for (const path of ['/api/me', '/api/team', '/api/quota', '/api/jobs', '/api/analytics/connection',
    '/api/keywords?q=claude', '/api/keywords/list?q=claude&tab=matching', '/api/keywords/for-you', '/api/keywords/rising?scope=niche', '/api/keywords/top-search-terms',
    '/api/outliers', '/api/outliers/search?kind=video', '/api/outliers/search?kind=video&q=claude', '/api/outliers/similar?video=' + VIDEO, '/api/trending?kind=video', '/api/most-viewed',
    '/api/channels/discover?q=claude', '/api/channels/discover', '/api/channels/suggested', `/api/competitors?ids=${rival.id}`, '/api/videos', '/api/tags?video=' + VIDEO,
    '/api/videos/details?ids=' + VIDEO, `/api/videos/${VIDEO}/history`, '/api/my-channel/analytics', '/api/my-channel/traffic', '/api/my-channel/videos']) {
    const { status, body } = await h.get(path);
    assert.equal(status, 200, path);
    assert.doesNotMatch(JSON.stringify(body), /vidiq/i, path);
  }
  const { score, ...saved } = (await h.get('/api/keywords/saved')).body.keywords[0];
  assert.deepEqual([saved, score], [{ keyword: 'old one', words: 2 }, null]);
  assert.equal((await h.get('/api/keywords/rising?scope=niche')).body.keywords.find((k: any) => k.keyword === 'old one').score, null);
  assert.equal((await h.send('DELETE', '/api/channels/' + rival.id)).status, 204);
});

test("vidIQ's own routes are gone", async (t) => {
  const h = await app(t);
  for (const path of ['vidiq', 'vidiq/credits', 'vidiq/activity', 'vidiq/connect', 'vidiq/callback', 'account', 'account/emails', 'plans', 'learn', 'coaches', 'ai/costs', 'comment-insights?niche=ai', `videos/${VIDEO}/earnings`]) {
    assert.equal((await h.get('/api/' + path)).status, 404, path);
  }
  for (const path of ['settings/vidiq-limit', 'vidiq/connect-channel', 'ai/thumbnails', 'ai/thumbnail-edit']) assert.equal((await h.send('POST', '/api/' + path, {})).status, 404, path);
  assert.equal((await h.send('DELETE', '/api/vidiq/connection')).status, 404);
});

test('what is being rebuilt on our own data says so', async (t) => {
  const h = await app(t);
  for (const path of ['my-channel/comments', 'my-channel/curve', 'my-channel/audience', `videos/${VIDEO}/changes`, `videos/${VIDEO}/transcript`]) {
    const { status, body } = await h.get('/api/' + path);
    assert.deepEqual([status, body.error], [501, 'Not available yet.'], path);
  }
  for (const tool of ['title-score', 'thumbnail-score', 'titles', 'chapters', 'comment-replies']) {
    const { status, body } = await h.send('POST', '/api/ai/' + tool, {});
    assert.deepEqual([status, body.error], [501, 'Not available yet.'], tool);
  }
});

test('no page has the word vidIQ', async (t) => {
  const web = new URL('../web/', import.meta.url);
  const files = readdirSync(new URL('src', web)).map((name) => 'src/' + name).concat('index.html');
  const found = files.flatMap((file) => readFileSync(new URL(file, web), 'utf8').split('\n').flatMap((line, i) => (/vidiq/i.test(line) ? `${file}:${i + 1}` : [])));
  assert.deepEqual(found, []);

  const h = await startTestApp({ env: { ...AUTH_ENV, RESEND_API_KEY: 'k', EMAIL_FROM: 'youtubeIQ <a@example.com>', CLAUDE_CLIENT_ID: 'id', CLAUDE_CLIENT_SECRET: 's' }, webRoot: '.' });
  t.after(h.close);
  for (const path of ['/', '/auth/forgot-password', '/auth/reset-password', '/auth/callback']) assert.doesNotMatch(await (await h.raw(path)).text(), /vidiq/i, path);
});
