import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';

const ENV = { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client.apps.googleusercontent.com', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' };
const TOKEN = 'https://oauth2.googleapis.com/token';
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';

type Fake = { revoked?: boolean; rows?: [string, number, number][] };

/** Google's token endpoint + the YouTube Analytics reports endpoint. */
function fakeAnalytics(state: Fake = {}) {
  return (url: URL, init?: RequestInit) => {
    if (url.href === TOKEN) {
      const form = new URLSearchParams(String(init?.body));
      if (form.get('grant_type') === 'authorization_code') {
        return { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3599, token_type: 'Bearer' };
      }
      if (state.revoked) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      return { access_token: 'access-2', expires_in: 3599, token_type: 'Bearer' };
    }
    if (url.origin + url.pathname === REPORTS) {
      return {
        columnHeaders: [{ name: 'insightTrafficSourceDetail' }, { name: 'views' }, { name: 'estimatedMinutesWatched' }],
        rows: state.rows ?? [],
      };
    }
    if (url.origin + url.pathname === 'https://oauth2.googleapis.com/revoke') return {};
    return undefined;
  };
}

type App = Awaited<ReturnType<typeof startTestApp>>;

/** Runs "Connect my channel": our redirect to Google, then Google's redirect back with a code. */
async function connect(h: App) {
  const start = await h.raw('/api/analytics/connect');
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const stateCookie = start.setCookies.find((c) => c.startsWith('yiq_connect='))!.split(';')[0];
  return h.raw(`/api/analytics/callback?code=google-code&state=${state}`, { headers: { cookie: stateCookie } });
}

test('connect sends me to Google asking for read-only YouTube Analytics, offline', async () => {
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics() });
  try {
    const res = await h.raw('/api/analytics/connect');
    assert.equal(res.status, 302);
    const to = new URL(res.headers.get('location')!);
    assert.equal(to.origin + to.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(to.searchParams.get('client_id'), 'desk-client.apps.googleusercontent.com');
    assert.equal(to.searchParams.get('scope'), 'https://www.googleapis.com/auth/yt-analytics.readonly');
    assert.equal(to.searchParams.get('access_type'), 'offline');
    assert.equal(to.searchParams.get('redirect_uri'), 'http://localhost:4545/api/analytics/callback');
    assert.ok(to.searchParams.get('state'));
  } finally { await h.close(); }
});

test('before connecting, top search terms say so; after, they list my YouTube-search terms by views', async () => {
  const fake: Fake = { rows: [['how to make ads with claude', 12, 30.5], ['claude code tutorial', 40, 95]] };
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics(fake) });
  try {
    assert.deepEqual((await h.get('/api/keywords/top-search-terms')).body, { connected: false });

    const back = await connect(h);
    assert.equal(back.status, 302);
    assert.equal(back.headers.get('location'), '/#/research/keywords?sub=top');

    const res = await h.get('/api/keywords/top-search-terms?days=7');
    assert.equal(res.status, 200);
    assert.equal(res.body.connected, true);
    assert.equal(res.body.days, 7);
    assert.deepEqual(res.body.terms, [
      { term: 'claude code tutorial', views: 40, minutes: 95 },
      { term: 'how to make ads with claude', views: 12, minutes: 30.5 },
    ]);

    const report = new URL(h.calls.find((c) => c.url.startsWith(REPORTS))!.url);
    assert.equal(report.searchParams.get('ids'), 'channel==MINE');
    assert.equal(report.searchParams.get('dimensions'), 'insightTrafficSourceDetail');
    assert.equal(report.searchParams.get('filters'), 'insightTrafficSourceType==YT_SEARCH');
    assert.equal(report.searchParams.get('metrics'), 'views,estimatedMinutesWatched');
    assert.equal(report.searchParams.get('sort'), '-views');
    assert.equal(report.searchParams.get('maxResults'), '25');
    // Test clock: 2026-12-18 12:00 UTC = 04:00 Pacific on the 18th; 7 days = the 11th to the 18th, like vidIQ.
    assert.equal(report.searchParams.get('startDate'), '2026-12-11');
    assert.equal(report.searchParams.get('endDate'), '2026-12-18');
    assert.equal(h.app.quota.status().used, 0, 'Analytics is free: no Data API units');
  } finally { await h.close(); }
});

test('a callback without the matching state is refused and stores nothing', async () => {
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics() });
  try {
    const res = await h.raw('/api/analytics/callback?code=google-code&state=forged');
    assert.equal(res.status, 400);
    assert.deepEqual((await h.get('/api/keywords/top-search-terms')).body, { connected: false });
  } finally { await h.close(); }
});

test('only 7, 28 or 90 days', async () => {
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics() });
  try {
    await connect(h);
    assert.equal((await h.get('/api/keywords/top-search-terms?days=5')).status, 400);
    const res = await h.get('/api/keywords/top-search-terms?days=28');
    assert.equal(res.body.days, 28);
    const report = new URL(h.calls.filter((c) => c.url.startsWith(REPORTS)).at(-1)!.url);
    assert.equal(report.searchParams.get('startDate'), '2026-11-20');
  } finally { await h.close(); }
});

test('results are kept 6 hours; after that YouTube Analytics is asked again with a fresh access token', async () => {
  const fake: Fake = { rows: [['first', 5, 1]] };
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics(fake) });
  try {
    await connect(h);
    await h.get('/api/keywords/top-search-terms');
    fake.rows = [['second', 9, 2]];
    h.clock.advance(5 * 3_600_000);
    assert.equal((await h.get('/api/keywords/top-search-terms')).body.terms[0].term, 'first');
    assert.equal(h.calls.filter((c) => c.url.startsWith(REPORTS)).length, 1);

    h.clock.advance(2 * 3_600_000); // 7 h: cache and the 1 h access token both expired
    assert.equal((await h.get('/api/keywords/top-search-terms')).body.terms[0].term, 'second');
    const reports = h.calls.filter((c) => c.url.startsWith(REPORTS));
    assert.equal(new Headers(reports.at(-1)!.init?.headers).get('authorization'), 'Bearer access-2');
  } finally { await h.close(); }
});

test('no search traffic in the period gives an empty list', async () => {
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics({ rows: [] }) });
  try {
    await connect(h);
    assert.deepEqual((await h.get('/api/keywords/top-search-terms')).body.terms, []);
  } finally { await h.close(); }
});

test('a revoked sign-in asks me to reconnect', async () => {
  const fake: Fake = { rows: [['x', 1, 1]] };
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics(fake) });
  try {
    await connect(h);
    fake.revoked = true;
    h.clock.advance(7 * 3_600_000);
    assert.deepEqual((await h.get('/api/keywords/top-search-terms')).body, { connected: false, reconnect: true });
  } finally { await h.close(); }
});

test('disconnect forgets the channel and tells Google to revoke the token', async () => {
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics() });
  try {
    await connect(h);
    assert.equal((await h.send('DELETE', '/api/analytics/connection')).status, 204);
    assert.deepEqual((await h.get('/api/keywords/top-search-terms')).body, { connected: false });
    assert.ok(h.calls.some((c) => c.url.startsWith('https://oauth2.googleapis.com/revoke')));
  } finally { await h.close(); }
});

test('connecting needs the OAuth client in .env', async () => {
  const h = await startTestApp({ fixtures: fakeAnalytics() });
  try {
    const res = await h.get('/api/analytics/connect');
    assert.equal(res.status, 400);
    assert.match(res.body.error, /YOUTUBE_OAUTH_CLIENT_ID/);
  } finally { await h.close(); }
});
