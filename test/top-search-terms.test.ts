import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.ts';
import { join } from 'node:path';
import { startTestApp, tempDir, TEST_ENV } from './harness.ts';
import { AUTH_ENV, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeChannel, fakeYouTube } from './fake-youtube.ts';

const ENV = { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client.apps.googleusercontent.com', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' };
const TOKEN = 'https://oauth2.googleapis.com/token';
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';

const mine = fakeChannel(1, '@agentdesk', 'Agent Desk'), youtube = fakeYouTube([mine], []);

type Fake = { revoked?: boolean; badClient?: boolean; reports401Once?: boolean; reports403?: boolean; rows?: [string, number, number][] };

/** Google's token endpoint + the YouTube Analytics reports endpoint. */
function fakeAnalytics(state: Fake = {}) {
  return (url: URL, init?: RequestInit) => {
    if (url.href === TOKEN) {
      const form = new URLSearchParams(String(init?.body));
      if (form.get('grant_type') === 'authorization_code') {
        return { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3599, token_type: 'Bearer' };
      }
      if (state.revoked) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      if (state.badClient) return Response.json({ error: 'invalid_client' }, { status: 401 });
      return { access_token: 'access-2', expires_in: 3599, token_type: 'Bearer' };
    }
    if (url.origin + url.pathname === REPORTS) {
      if (state.reports401Once) { state.reports401Once = false; return Response.json({ error: { code: 401 } }, { status: 401 }); }
      if (state.reports403) return Response.json({ error: { code: 403, message: 'YouTube Analytics API has not been used in project' } }, { status: 403 });
      return {
        columnHeaders: [{ name: 'insightTrafficSourceDetail' }, { name: 'views' }, { name: 'estimatedMinutesWatched' }],
        rows: state.rows ?? [],
      };
    }
    if (url.origin + url.pathname === 'https://oauth2.googleapis.com/revoke') return {};
    if (url.searchParams.get('mine') === 'true' || url.searchParams.get('forHandle') === '@agentdesk') return youtube(new URL(url.href.replace('mine=true', 'id=' + mine.id)), init); // which channel I picked
    return youtube(url, init);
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

test('connect sends me to Google for lasting (offline) access', async () => {
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics() });
  try {
    const res = await h.raw('/api/analytics/connect');
    assert.equal(res.status, 302);
    const to = new URL(res.headers.get('location')!);
    assert.equal(to.origin + to.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(to.searchParams.get('client_id'), 'desk-client.apps.googleusercontent.com');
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
    assert.equal(back.headers.get('location'), '/#/channel-settings');

    const before = (await h.app.quota.status()).used;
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
    // Test clock: 2026-12-18 12:00 UTC = 04:00 Pacific on the 18th; 7 days = the 12th to the 18th, both included.
    assert.equal(report.searchParams.get('startDate'), '2026-12-12');
    assert.equal(report.searchParams.get('endDate'), '2026-12-18');
    assert.equal((await h.app.quota.status()).used, before, 'Analytics is free: no Data API units');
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
    assert.equal(report.searchParams.get('startDate'), '2026-11-21');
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

test('cancelling at Google says so and stores nothing', async () => {
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics() });
  try {
    const start = await h.raw('/api/analytics/connect');
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const stateCookie = start.setCookies.find((c) => c.startsWith('yiq_connect='))!.split(';')[0];
    const res = await h.raw(`/api/analytics/callback?error=access_denied&state=${state}`, { headers: { cookie: stateCookie } });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /cancelled/i);
    assert.deepEqual((await h.get('/api/keywords/top-search-terms')).body, { connected: false });
  } finally { await h.close(); }
});

test('a wrong client secret is a setup error, not a revoked channel', async () => {
  const fake: Fake = {};
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics(fake) });
  try {
    await connect(h);
    fake.badClient = true;
    h.clock.advance(7 * 3_600_000);
    const res = await h.get('/api/keywords/top-search-terms');
    assert.equal(res.status, 502);
    assert.match(res.body.error, /YOUTUBE_OAUTH_CLIENT_SECRET/);
    fake.badClient = false;
    assert.equal((await h.get('/api/keywords/top-search-terms')).body.connected, true, 'still connected once the secret is right');
  } finally { await h.close(); }
});

test('a 401 from YouTube Analytics gets one fresh access token and a retry', async () => {
  const fake: Fake = { rows: [['retry works', 3, 1]], reports401Once: true };
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics(fake) });
  try {
    await connect(h);
    const res = await h.get('/api/keywords/top-search-terms');
    assert.equal(res.body.terms[0].term, 'retry works');
    assert.equal(h.calls.filter((c) => c.url.startsWith(REPORTS)).length, 2);
  } finally { await h.close(); }
});

test('YouTube Analytics API turned off in Google Cloud says what to do', async () => {
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics({ reports403: true }) });
  try {
    await connect(h);
    const res = await h.get('/api/keywords/top-search-terms');
    assert.equal(res.status, 502);
    assert.match(res.body.error, /turn on the YouTube Analytics API/i);
  } finally { await h.close(); }
});

const ONLINE = { ...AUTH_ENV, ...ENV, TOKEN_KEY: 'online-token-key-from-vercel-settings-0123456789' };

/** The live app: the owner signs in, then connects; Google answers both sign-ins. */
async function online(env: Record<string, string> = ONLINE, fake: Fake = {}) {
  const google = fakeGoogle({ email: 'owner@gmail.com' });
  const h = await startTestApp({ env, fixtures: (url, init) => fakeAnalytics(fake)(url, init) ?? google(url) });
  const owner = sessionCookie(await signIn(h))!;
  const raw = (path: string, cookie = '') => h.raw(path, { headers: { cookie: [owner, cookie].filter(Boolean).join('; ') } });
  return { h, raw, fake };
}

test('online, connect uses the Web client and the public address; refresh uses that client too', async (t) => {
  const { h, raw } = await online(ONLINE, { rows: [['claude code', 9, 3]] });
  t.after(h.close);
  const start = await raw('/api/analytics/connect');
  assert.equal(start.status, 302);
  const to = new URL(start.headers.get('location')!);
  assert.equal(to.searchParams.get('client_id'), 'test-client-id');
  assert.equal(to.searchParams.get('redirect_uri'), 'https://yiq.example/api/analytics/callback');

  const state = to.searchParams.get('state')!;
  const stateCookie = start.setCookies.find((c) => c.startsWith('yiq_connect='))!.split(';')[0];
  assert.equal((await raw(`/api/analytics/callback?code=google-code&state=${state}`, stateCookie)).status, 302);
  const forms = h.calls.filter((c) => c.url === TOKEN).map((c) => new URLSearchParams(String(c.init?.body)));
  const swap = forms.find((f) => f.get('code') === 'google-code')!;
  assert.deepEqual([swap.get('client_id'), swap.get('client_secret'), swap.get('redirect_uri')],
    ['test-client-id', 'test-client-secret', 'https://yiq.example/api/analytics/callback']);

  h.clock.advance(2 * 3_600_000); // the first access token has expired
  const terms = await raw('/api/keywords/top-search-terms');
  assert.equal(JSON.parse(await terms.text()).terms[0].term, 'claude code');
  const refresh = h.calls.filter((c) => c.url === TOKEN).map((c) => new URLSearchParams(String(c.init?.body))).find((f) => f.get('grant_type') === 'refresh_token')!;
  assert.deepEqual([refresh.get('client_id'), refresh.get('client_secret')], ['test-client-id', 'test-client-secret']); // not the Desktop client
});

test('online, connect needs TOKEN_KEY; a branch preview can\'t connect at all', async (t) => {
  const { TOKEN_KEY: _, ...noKey } = ONLINE;
  const live = await online(noKey);
  t.after(live.h.close);
  const refused = await live.raw('/api/analytics/connect');
  assert.equal(refused.status, 400);
  assert.match(await refused.text(), /TOKEN_KEY/);

  const preview = await startTestApp({ env: { ...ENV, VERCEL_ENV: 'preview', PUBLIC_URL: 'https://yiq-git-x.vercel.app' }, fixtures: fakeAnalytics() });
  t.after(preview.close);
  const res = await preview.raw('/api/analytics/connect');
  assert.equal(res.status, 400);
  assert.match(await res.text(), /preview/i);
});

test('a token saved with TOKEN_KEY still reads after the OAuth client secret changes', async () => {
  const dataDir = join(tempDir('yiq-tokenkey-'), 'pglite');
  const env = { ...ENV, TOKEN_KEY: 'laptop-token-key-0123456789-0123456789' };
  const first = await startTestApp({ env, dataDir, fixtures: fakeAnalytics({ rows: [['still here', 1, 1]] }) });
  await connect(first);
  await first.close();

  const second = await startTestApp({ env: { ...env, YOUTUBE_OAUTH_CLIENT_SECRET: 'new-desk-secret' }, dataDir, fixtures: fakeAnalytics({ rows: [['still here', 1, 1]] }) });
  try {
    const body = (await second.get('/api/keywords/top-search-terms')).body;
    assert.equal(body.connected, true);
    assert.equal(body.terms[0].term, 'still here');
  } finally { await second.close(); }
});

test('the saved Google token is encrypted in the database file and still works after a restart', async () => {
  const dataDir = join(tempDir('yiq-tst-'), 'pglite');
  const fake: Fake = { rows: [['after restart', 2, 1]] };
  const first = await startTestApp({ env: ENV, dataDir, fixtures: fakeAnalytics(fake) });
  await connect(first);
  await first.close();

  const raw = openStore(dataDir);
  const stored = (await raw.get<{ refresh_token: string }>('SELECT refresh_token FROM analytics_connection'))!.refresh_token;
  await raw.close();
  assert.ok(!stored.includes('refresh-1'), 'a copied database or backup must not hold the plain token');

  const second = await startTestApp({ env: ENV, dataDir, now: '2026-12-19T12:00:00Z', fixtures: fakeAnalytics(fake) });
  try {
    assert.equal((await second.get('/api/keywords/top-search-terms')).body.terms[0].term, 'after restart');
    const refresh = second.calls.find((c) => c.url === TOKEN)!;
    assert.equal(new URLSearchParams(String(refresh.init?.body)).get('refresh_token'), 'refresh-1');
  } finally { await second.close(); }
});

test('the daily job sends one Telegram reminder 6 days after connecting (Google ends Testing-mode access at 7)', async () => {
  const h = await startTestApp({ env: ENV, fixtures: fakeAnalytics() });
  try {
    await h.app.jobs.run('daily');
    assert.equal(h.telegram.length, 0, 'not connected: nothing to remind');
    await connect(h);
    h.clock.advance(5 * 86_400_000);
    await h.app.jobs.run('daily');
    assert.equal(h.telegram.length, 0);
    h.clock.advance(86_400_000);
    await h.app.jobs.run('daily');
    assert.equal(h.telegram.length, 1);
    assert.match((h.telegram[0] as { text: string }).text, /Channel Settings.*Re-authenticate/);
    h.clock.advance(86_400_000);
    await h.app.jobs.run('daily');
    assert.equal(h.telegram.length, 1, 'only one reminder per connection');

    await connect(h); // reconnecting starts a new 7 days
    h.clock.advance(6 * 86_400_000);
    await h.app.jobs.run('daily');
    assert.equal(h.telegram.length, 2);
  } finally { await h.close(); }
});

test('a place with another TOKEN_KEY sees "Reconnect" but leaves the saved connection alone for the others', async () => {
  const dataDir = join(tempDir('yiq-otherkey-'), 'pglite');
  const env = { ...ENV, TOKEN_KEY: 'first-token-key-0123456789-0123456789' };
  const fake: Fake = { rows: [['kept', 1, 1]] };
  const first = await startTestApp({ env, dataDir, fixtures: fakeAnalytics(fake) });
  await connect(first);
  await first.close();

  const other = await startTestApp({ env: { ...env, TOKEN_KEY: 'another-token-key-0123456789-01234567' }, dataDir, fixtures: fakeAnalytics(fake) });
  assert.deepEqual((await other.get('/api/keywords/top-search-terms')).body, { connected: false, reconnect: true });
  await other.close();

  const noClient = await startTestApp({ env: { ...env, YOUTUBE_OAUTH_CLIENT_ID: '' }, dataDir, fixtures: fakeAnalytics(fake) });
  const { body } = await noClient.get('/api/analytics/connection');
  await noClient.close();
  assert.deepEqual(body, { connected: false, reconnect: true }, 'the client that made it is not set up here');

  const again = await startTestApp({ env, dataDir, now: '2026-12-19T12:00:00Z', fixtures: fakeAnalytics(fake) });
  try {
    assert.equal((await again.get('/api/keywords/top-search-terms')).body.terms[0].term, 'kept'); // not marked revoked
  } finally { await again.close(); }
});
