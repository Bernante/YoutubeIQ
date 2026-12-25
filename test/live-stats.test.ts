import { test } from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { createLiveHandler, createVercelHandler } from '../server/vercel.ts';
import { fakeClock, fakeFetch, startPostgresServer, startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV, connectReadOnly, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, STEP = 15 * MINUTE;
const NOW = '2026-12-20T08:00:00Z'; // midnight Pacific: a new quota day
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const before = (ms: number) => new Date(Date.parse(NOW) - ms).toISOString();

type T = { after: (fn: () => unknown) => void };

/** An app following my channel; `run(n, each)` makes n checks 15 minutes apart, `each` changing the counts before every one. */
async function following(t: T, opts: { videos?: (channel: ReturnType<typeof fakeChannel>) => FakeVideo[]; env?: Record<string, string>; report?: () => unknown } = {}) {
  const channel = fakeChannel(1, '@agentdesk');
  const videos = opts.videos?.(channel) ?? [fakeVideo(channel, before(20 * DAY), { views: 100, title: 'Old' }), fakeVideo(channel, before(5 * DAY), { views: 500, title: 'New' })];
  const youtube = fakeYouTube([channel], videos);
  const state = { down: false };
  const h = await startTestApp({
    now: NOW, env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret', ...opts.env },
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'a', refresh_token: 'r', expires_in: 3599, scope: 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl' };
      if (url.origin + url.pathname === REPORTS) return opts.report?.();
      if (state.down && url.hostname === 'www.googleapis.com') return Response.json({ error: { message: 'backendError' } }, { status: 500 });
      return youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + channel.id)) : url, init);
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: channel.id });
  await h.app.jobs.run('hourly');
  const check = () => h.app.liveStats.check();
  const run = async (n: number, each: (i: number) => void = () => {}) => {
    for (let i = 0; i < n; i++) {
      h.clock.advance(STEP);
      each(i);
      await check();
    }
  };
  const read = async () => (await h.get('/api/live-stats')).body;
  return { h, channel, videos, state, check, run, read };
}

test('views of the last 60 minutes, 48 hours and 7 days are the growth of the public counts between our checks', async (t) => {
  const { videos: [old, fresh], check, run, read, h } = await following(t);
  await check();
  await run(7 * 24 * 4, (i) => { fresh.views += 2; if (i % 4 === 0) old.views += 1; });
  const body = await read();
  assert.deepEqual([body.numbers.views60m.views, body.numbers.views48h.views, body.numbers.views7d.views], [9, 48 * 9, 168 * 9]);
  assert.equal(body.checkedAt, h.clock.now().toISOString());
  assert.equal(body.numbers.views60m.to, body.checkedAt);
  assert.equal(Date.parse(body.numbers.views60m.to) - Date.parse(body.numbers.views60m.from), HOUR);
  assert.deepEqual([body.step, body.videos, body.followed], [15, 2, true]);
  // The charts: 15-minute steps, then hours, then days.
  assert.deepEqual([body.numbers.views60m.bars.length, body.numbers.views48h.bars.length, body.numbers.views7d.bars.length], [4, 48, 7]);
  assert.deepEqual(body.numbers.views48h.bars.map((b: { views: number }) => b.views), Array(48).fill(9));
  assert.deepEqual(body.numbers.views60m.top.map((v: { title: string; views: number }) => [v.title, v.views]), [['New', 8], ['Old', 1]]);
});

test('a number the checks do not reach back for is not shown: it says since when they count and when it comes', async (t) => {
  const { check, run, read, videos } = await following(t);
  const none = await read();
  assert.deepEqual([none.numbers.views60m.views, none.numbers.views60m.why, none.checkedAt], [null, 'late', null]);
  await check();
  await run(3, () => { videos[1].views += 10; });
  const early = (await read()).numbers.views60m;
  assert.deepEqual([early.views, early.why, early.since, early.ready], [null, 'collecting', new Date(NOW).toISOString(), new Date(Date.parse(NOW) + HOUR).toISOString()]);
  await run(1);
  const { views60m, views48h } = (await read()).numbers;
  assert.equal(views60m.views, 30);
  assert.deepEqual([views48h.views, views48h.why, views48h.ready], [null, 'collecting', new Date(Date.parse(NOW) + 2 * DAY).toISOString()]);
});

test('missed checks: the 60 minutes wait until the checks cover them again, the 48 hours keep every view', async (t) => {
  const { check, run, read, videos, h } = await following(t);
  await check();
  await run(48 * 4, () => { videos[1].views += 1; });
  h.clock.advance(20 * MINUTE);
  assert.equal((await read()).numbers.views60m.views, 4, 'the next check is only a little late');
  h.clock.advance(5 * MINUTE);
  const late = (await read()).numbers;
  assert.deepEqual([late.views60m.views, late.views60m.why, late.views48h.views], [null, 'late', 192]);
  h.clock.advance(4 * HOUR + 11 * MINUTE);
  assert.equal((await read()).numbers.views48h.why, 'late');
  videos[1].views += 50;
  await check();
  const back = (await read()).numbers;
  assert.deepEqual([back.views60m.views, back.views60m.why], [null, 'collecting'], 'nobody knows when in the gap the 50 views came');
  assert.equal(back.views48h.views, 192 - 18 + 50, 'over 48 hours the gap in between loses nothing');
  const last = h.clock.now().toISOString();
  h.clock.advance(20 * DAY);
  assert.deepEqual([(await read()).checkedAt, (await read()).numbers.views7d.why], [last, 'late'], 'after weeks it still knows when the last check was');
});

test('a video that came out during the period counts from its first view; one found later than it came out only where the period covers it', async (t) => {
  const { check, run, read, videos, h, channel } = await following(t);
  await check();
  await run(8);
  const added = fakeVideo(channel, h.clock.now().toISOString(), { views: 0, title: 'Just out' });
  videos.push(added);
  await run(5, () => { added.views += 10; }); // YouTube has it for 75 minutes before the hourly job finds it
  await h.app.jobs.run('hourly');
  h.clock.advance(STEP);
  added.views += 10;
  await check();
  const { views60m } = (await read()).numbers;
  assert.deepEqual([views60m.views, views60m.leftOut], [0, 60], '60 views since it came out 90 minutes ago, not in the last 60');
  await run(4, () => { added.views += 5; });
  const later = (await read()).numbers.views60m;
  assert.deepEqual([later.views, later.leftOut, later.top[0].title], [20, 0, 'Just out']);
});

test('a video YouTube leaves out of one answer, or that takes views back, does not break the count', async (t) => {
  const { check, run, read, videos } = await following(t);
  await check();
  await run(1, () => { videos[1].views += 10; });
  await run(1, () => { videos[1].privacy = 'private'; });
  await run(1, () => { delete videos[1].privacy; videos[1].views += 5; });
  await run(1, () => { videos[0].views -= 3; });
  assert.equal((await read()).numbers.views60m.views, 12);
});

test('a day of checks stays under 100 units, subscribers included', async (t) => {
  const { check, run, read, h, channel } = await following(t);
  const used = async () => (await h.get('/api/quota')).body.used as number;
  const start = await used();
  assert.deepEqual(await check(), { status: 'ok', units: 2, detail: null }); // the first also asks for the subscribers
  channel.subs = 1_234;
  await run(95);
  assert.equal(await used() - start, 99);
  const { subscribers } = (await read()).numbers;
  assert.equal(subscribers.count, 1_234);
  // Starts that come on top, such as one delivered twice, can't pass the limit.
  h.clock.advance(6 * MINUTE);
  const more = await check();
  assert.deepEqual([more.status, more.units], ['skipped', 0]);
  assert.equal(await used() - start, 99);
  h.clock.advance(9 * MINUTE); // midnight Pacific
  assert.equal((await check()).status, 'ok');
});

test('the checks stop while the YouTube units of the day are nearly used, and the page says so', async (t) => {
  const { check, read, h } = await following(t, { env: { QUOTA_WARN_UNITS: '500' } });
  await check();
  await h.app.quota.charge(500);
  h.clock.advance(STEP);
  const calls = h.calls.length;
  assert.equal((await check()).status, 'skipped');
  assert.equal(h.calls.length, calls);
  assert.equal((await read()).paused, '2026-12-21T08:00:00.000Z');
});

test('a start delivered twice, or two at once, counts nothing twice', async (t) => {
  const { check, run, read, videos, h } = await following(t);
  await check();
  assert.equal((await check()).status, 'skipped');
  h.clock.advance(STEP);
  videos[1].views += 10;
  await Promise.all([check(), check()]);
  await run(3);
  assert.equal((await read()).numbers.views60m.views, 10);
});

test('a check that YouTube does not answer stores nothing; the next one catches up', async (t) => {
  const { check, run, read, videos, state, h } = await following(t);
  await check();
  await run(1, () => { videos[1].views += 10; });
  state.down = true;
  h.clock.advance(STEP);
  await assert.rejects(check, /backendError/);
  state.down = false;
  await run(2, () => { videos[1].views += 1; });
  assert.equal((await read()).numbers.views60m.views, 12);
});

test('without my channel among the followed ones, or without videos, nothing is asked and the page knows why', async (t) => {
  const h = await startTestApp({ now: NOW, fixtures: fakeYouTube([]) });
  t.after(h.close);
  assert.equal((await h.app.liveStats.check()).status, 'skipped');
  assert.equal(h.calls.length, 0);
  const { status, body } = await h.get('/api/live-stats');
  assert.deepEqual([status, body.followed, body.numbers.subscribers.count, body.numbers.views60m.views], [200, false, null, null]);
  const empty = await following(t, { videos: () => [] });
  assert.equal((await empty.check()).status, 'skipped');
  assert.deepEqual([(await empty.read()).videos, (await empty.read()).numbers.subscribers.count], [0, 1000]);
});

test('watch time of 7 days comes from YouTube Analytics with the days it covers, and is asked at most every 6 hours', async (t) => {
  const names = ['day', 'views', 'engagedViews', 'estimatedMinutesWatched', 'subscribersGained', 'subscribersLost', 'likes', 'comments', 'shares', 'averageViewPercentage'];
  let asked = 0, fails = true;
  const { h, read } = await following(t, {
    report: () => {
      asked++;
      if (fails) return Response.json({}, { status: 500 });
      return { columnHeaders: names.map((name) => ({ name })), rows: Array.from({ length: 12 }, (_, i) => [new Date(Date.parse('2026-12-18') - i * DAY).toISOString().slice(0, 10), 5, 5, 10 + i, 0, 0, 0, 0, 0, 50]) };
    },
  });
  assert.deepEqual((await read()).numbers.watch7d, { minutes: null, connected: false });
  await connectReadOnly(h);
  const failed = await read();
  assert.match(failed.numbers.watch7d.error, /500/);
  assert.equal(failed.numbers.subscribers.count, 1000, 'the other numbers still come');
  fails = false;
  const watch = (await read()).numbers.watch7d;
  assert.deepEqual([watch.minutes, watch.start, watch.end, watch.days.length], [91, '2026-12-12', '2026-12-18', 7]);
  const so = asked;
  await read();
  assert.equal(asked, so);
  h.clock.advance(6 * HOUR);
  await read();
  assert.equal(asked, so + 1);
  await h.send('DELETE', '/api/analytics/connection');
  assert.deepEqual((await read()).numbers.watch7d, { minutes: null, connected: false });
});

test('the owner chooses which numbers show, at least 3, and exact or rounded; it is kept for every place that reads them', async (t) => {
  const { h, read } = await following(t);
  const first = await read();
  assert.deepEqual([first.show, first.exact], [['views60m', 'views48h', 'views7d', 'watch7d', 'subscribers'], false]);
  const save = (body: unknown) => h.send('POST', '/api/settings/live-stats', body);
  assert.deepEqual((await save({ show: ['subscribers', 'views48h', 'views60m'], exact: true })).body, { show: ['views60m', 'views48h', 'subscribers'], exact: true });
  for (const wrong of [{ show: ['views60m', 'views48h'], exact: true }, { show: ['views60m', 'views60m', 'views60m'], exact: true }, { show: ['views60m', 'views48h', 'revenue'], exact: true }, { show: first.show }, {}]) {
    assert.equal((await save(wrong)).status, 400, JSON.stringify(wrong));
  }
  const now = await read();
  assert.deepEqual([now.show, now.exact], [['views60m', 'views48h', 'subscribers'], true]);
});

test('members see the numbers but only the owner changes which ones show; strangers get nothing', async (t) => {
  const who = { email: 'member@gmail.com' };
  const h = await startTestApp({ now: NOW, env: AUTH_ENV, fixtures: fakeGoogle(who) });
  t.after(h.close);
  const cookie = sessionCookie(await signIn(h))!;
  const headers = { cookie, host: 'yiq.example', 'content-type': 'application/json' };
  assert.equal((await h.raw('/api/live-stats', { headers })).status, 200);
  assert.equal((await h.raw('/api/settings/live-stats', { method: 'POST', headers, body: '{"show":["views60m","views48h","views7d"],"exact":true}' })).status, 403);
  assert.equal((await h.raw('/api/live-stats', { headers: { host: 'yiq.example' } })).status, 401);
});

test('checks go after 30 days, and with the channel when it is no longer followed', async (t) => {
  const { h, check, channel } = await following(t);
  const kept = async () => Number((await h.app.store.get<{ n: number }>('SELECT count(*) AS n FROM live_checks'))!.n);
  await check();
  h.clock.advance(29 * DAY);
  await h.app.jobs.run('daily');
  assert.equal(await kept(), 1);
  h.clock.advance(2 * DAY);
  await check();
  await h.app.jobs.run('daily');
  assert.equal(await kept(), 1);
  await h.send('DELETE', '/api/channels/' + channel.id);
  assert.equal(await kept(), 0);
});

test("Vercel's scheduler starts a check every 15 minutes; the function has no address and nobody else can start one", async (t) => {
  const pg = await startPostgresServer();
  const deps = { env: { ...TEST_ENV, ...AUTH_ENV, VERCEL_ENV: 'production', DATABASE_URL: pg.url }, now: fakeClock(NOW).now, fetch: fakeFetch(fakeYouTube([])).fetch };
  const servers = [createLiveHandler(deps), createVercelHandler(deps)].map((handler) => http.createServer(handler));
  t.after(async () => { for (const s of servers) await new Promise((resolve) => s.close(resolve)); await pg.close(); });
  const [live, site] = await Promise.all(servers.map(async (s) => {
    await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  }));
  const res = await fetch(live, { method: 'POST' });
  assert.deepEqual([res.status, (await res.json() as { status: string }).status], [200, 'skipped']); // no channel followed
  assert.equal(pg.stats().activeConnections, 0);
  assert.ok([401, 403, 404].includes((await fetch(site + '/api/live', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status));
  const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
  assert.deepEqual(config.functions['api/live.ts'].experimentalTriggers, [{ type: 'schedule/v1beta' }]);
  assert.deepEqual(config.schedules.live, { schedule: '*/15 * * * *', function: 'api/live' });
  assert.deepEqual(config.schedules.hourly, { schedule: '0 * * * *', function: 'api/hourly' });
});
