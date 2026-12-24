import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { connectChannel } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const DAY = 86_400_000, MILESTONES = '/api/milestones';
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
const day = (iso: string, plus = 0) => new Date(Date.parse(iso) + plus * DAY).toISOString().slice(0, 10);

/** What one day on the stand-in Analytics gave: by video, traffic source and kind of content. */
type Row = { day: string; video: string; source?: string; type?: string; minutes?: number; engaged?: number };
type Life = { day: string; views?: number; likes?: number; comments?: number; minutes?: number; gained?: number; lost?: number };
type Google = { rows?: Row[]; life?: Life[]; ended?: boolean; fails?: 'day' | 'insightTrafficSourceType' };

/** YouTube Analytics as its documentation describes the two reports: it filters by video and dates itself. */
function analytics(google: Google, q: URLSearchParams): unknown {
  const dimensions = q.get('dimensions')!.split(','), metrics = q.get('metrics')!.split(',');
  if (google.fails && dimensions.includes(google.fails) && (google.fails !== 'day' || dimensions.length === 1)) return new Response('', { status: 500 });
  const inside = (r: { day: string }) => r.day >= q.get('startDate')! && r.day <= q.get('endDate')!;
  const answer = (rows: Record<string, unknown>[]) => ({ columnHeaders: [...dimensions, ...metrics].map((name) => ({ name })), rows: rows.map((r) => [...dimensions, ...metrics].map((name) => r[name] ?? 0)) });
  if (dimensions.join() === 'day') {
    return answer((google.life ?? []).filter(inside).map((r) => ({ day: r.day, views: r.views, likes: r.likes, comments: r.comments, estimatedMinutesWatched: r.minutes, subscribersGained: r.gained, subscribersLost: r.lost })));
  }
  const ids = /^video==(.+)$/.exec(q.get('filters') ?? '')![1].split(',');
  const days = (Date.parse(q.get('endDate')!) - Date.parse(q.get('startDate')!)) / DAY + 1;
  if (ids.length * days > 50_000) return new Response('', { status: 400 }); // YouTube's own limit for this report
  return answer((google.rows ?? []).filter((r) => inside(r) && ids.includes(r.video))
    .map((r) => ({ day: r.day, insightTrafficSourceType: r.source ?? 'YT_SEARCH', creatorContentType: r.type ?? 'VIDEO_ON_DEMAND', estimatedMinutesWatched: r.minutes, engagedViews: r.engaged })));
}

async function app(t: TestContext, now: string, channel: FakeChannel, videos: FakeVideo[], google: Google = {}) {
  const youtube = fakeYouTube([channel], videos);
  const h = await startTestApp({
    env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' }, now,
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return google.ended ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      if (url.origin + url.pathname === REPORTS) return analytics(google, url.searchParams);
      return youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + channel.id)) : url, init);
    },
  });
  t.after(h.close);
  return h;
}
const agentDesk = (over: Partial<FakeChannel> = {}): FakeChannel => ({ ...fakeChannel(1, '@agentdesk', 'Agent Desk'), subs: 19, views: 0, created: '2025-01-01T00:00:00Z', ...over });
const need = (body: any, tier: string, key: string) => body.partner.tiers.find((x: any) => x.key === tier).needs.find((x: any) => x.key === key);
const kind = (body: any, key: string) => body.kinds.find((x: any) => x.key === key);
/** `minutes` a day on `video` for the `days` days up to `end`. */
const daily = (video: FakeVideo, end: string, days: number, over: Partial<Row>): Row[] => Array.from({ length: days }, (_, i) => ({ day: day(end, -i), video: video.id, ...over }));

const NOW = '2027-03-20T20:00:00Z', END = '2027-03-18'; // YouTube has counted up to two days ago

test('only watch time of my public long videos without ads counts, and only Shorts views from the Shorts feed', async (t) => {
  const channel = agentDesk(), old = '2026-06-01T12:00:00Z';
  const long = fakeVideo(channel, old), short = fakeVideo(channel, old, { durationSec: 40 });
  const unlisted = fakeVideo(channel, old, { privacy: 'unlisted' }), priv = fakeVideo(channel, old, { privacy: 'private' });
  const h = await app(t, NOW, channel, [long, short, unlisted, priv], { rows: [
    { day: END, video: long.id, minutes: 600, engaged: 70 }, { day: END, video: long.id, source: 'ADVERTISING', minutes: 6000 },
    { day: END, video: long.id, type: 'LIVE_STREAM', minutes: 60 }, { day: day(END, -365), video: long.id, minutes: 6000 }, // a day too old
    { day: END, video: short.id, type: 'SHORTS', source: 'SHORTS', minutes: 300, engaged: 900 }, { day: END, video: short.id, type: 'SHORTS', source: 'YT_SEARCH', engaged: 50 },
    { day: day(END, -90), video: short.id, type: 'SHORTS', source: 'SHORTS', engaged: 5000 }, // a day too old
    { day: END, video: unlisted.id, minutes: 6000 }, { day: END, video: priv.id, minutes: 6000 },
  ] });
  await connectChannel(h);
  const { status, body } = await h.get(MILESTONES);
  assert.equal(status, 200);
  assert.deepEqual([need(body, 'full', 'hours').now, need(body, 'full', 'shorts').now], [11, 900]);
  assert.deepEqual([body.partner.counted.start, body.partner.counted.end], [day(END, -364), END]);
});

test('the limits are those of YouTube on the day: from 1 February 2027 they are higher, and before that both show', async (t) => {
  const limits = (body: any) => ['subscribers', 'hours', 'shorts'].map((key) => { const n = need(body, 'full', key); return [n.limit, n.next]; });
  const channel = agentDesk(), h = await app(t, '2027-01-31T20:00:00Z', channel, []);
  const before = (await h.get(MILESTONES)).body;
  assert.deepEqual(limits(before), [[1000, null], [4000, { limit: 8000, from: '2027-02-01' }], [10_000_000, { limit: 20_000_000, from: '2027-02-01' }]]);
  h.clock.set('2027-02-01T20:00:00Z');
  const after = (await h.get(MILESTONES)).body;
  assert.deepEqual(limits(after), [[1000, null], [8000, null], [20_000_000, null]]);
  assert.deepEqual(['subscribers', 'uploads', 'hours', 'shorts'].map((key) => need(after, 'early', key).limit), [500, 3, 3000, 3_000_000]);
  assert.equal(after.partner.checked, '2026-12-25');
  assert.ok(after.partner.sources.every((s: any) => s.url.startsWith('https://support.google.com/youtube/answer/')));
});

test('hours: a date from the last 28 days, that knows the hours leaving the 365 days', async (t) => {
  const channel = agentDesk(), video = fakeVideo(channel, '2026-01-01T12:00:00Z');
  // 20 hours a day for the last 28 days: 560 now, 3,000 after 122 more days (28 x 20 + 122 x 20), when nothing has left yet.
  const h = await app(t, NOW, channel, [video], { rows: daily(video, END, 28, { minutes: 1200 }) });
  await connectChannel(h);
  const early = need((await h.get(MILESTONES)).body, 'early', 'hours');
  assert.deepEqual([early.now, early.on], [560, day(END, 122)]);
  assert.match(early.note, /^On pace for Jul 18, 2027: 560 hours in the last 28 days/);
  // 20 a day are 7,300 in a year: the 8,000 of the full program never come, however long it goes on.
  const full = need((await h.get(MILESTONES)).body, 'full', 'hours');
  assert.equal(full.on, null);
  assert.match(full.note, /7,300 in 365 days/);
});

test('hours that leave the 365 days push the date back', async (t) => {
  const channel = agentDesk(), video = fakeVideo(channel, '2025-01-01T12:00:00Z');
  // 2,000 hours on the day that leaves first, then 10 hours a day: 2,280 now, 290 tomorrow. Without that it would be 72 days.
  const h = await app(t, NOW, channel, [video], { rows: [{ day: day(END, -364), video: video.id, minutes: 120_000 }, ...daily(video, END, 28, { minutes: 600 })] });
  await connectChannel(h);
  const early = need((await h.get(MILESTONES)).body, 'early', 'hours');
  assert.deepEqual([early.now, early.on], [2280, day(END, 272)]);
});

test('a date from 1 February 2027 on goes by the higher limit, one before it by the old', async (t) => {
  const channel = agentDesk(), video = fakeVideo(channel, '2026-06-01T12:00:00Z'), end = '2026-12-23';
  for (const [minutes, on] of [[3600, '2027-01-31'], [3000, '2027-05-04']] as const) { // 1,680 + 39 x 60 = 4,020 in time; 1,400 + 132 x 50 = 8,000
    const h = await app(t, '2026-12-25T20:00:00Z', channel, [video], { rows: daily(video, end, 28, { minutes }) });
    await connectChannel(h);
    assert.equal(need((await h.get(MILESTONES)).body, 'full', 'hours').on, on);
  }
});

test('a channel whose first video is younger than 28 days gets no date but the day it can come', async (t) => {
  const channel = agentDesk(), video = fakeVideo(channel, '2027-03-01T20:00:00Z');
  const h = await app(t, NOW, channel, [video], { rows: daily(video, END, 17, { minutes: 6000 }) });
  await connectChannel(h);
  const hours = need((await h.get(MILESTONES)).body, 'early', 'hours');
  assert.deepEqual([hours.now, hours.on], [1700, null]);
  assert.match(hours.note, /^Too little data for a date: your first public video came out on Mar 1, 2027.*28 full days.*Mar 31, 2027/);
});

test('subscribers: a date from our own daily counts of 28 days; fewer than 10 more is no pace', async (t) => {
  const channel = agentDesk({ subs: 100 }), h = await app(t, '2027-02-20T12:00:00Z', channel, [fakeVideo(channel, '2026-06-01T12:00:00Z')]);
  await h.send('POST', '/api/channels', { input: channel.id });
  let body = (await h.get(MILESTONES)).body;
  assert.match(need(body, 'early', 'subscribers').note, /^Too little data for a date: .*since Feb 20, 2027.*28 days.*Mar 20, 2027/);
  for (let i = 1; i <= 28; i++) { h.clock.advance(DAY); channel.subs += 10; await h.app.jobs.run('daily'); }
  body = (await h.get(MILESTONES)).body;
  const early = need(body, 'early', 'subscribers');
  assert.deepEqual([early.now, early.on], [380, day('2027-03-20', 12)]);
  assert.match(early.note, /^On pace for Apr 1, 2027: 280 more in the last 28 days/);
  channel.subs = 105; // some left
  for (let i = 1; i <= 27; i++) { h.clock.advance(DAY); await h.app.jobs.run('daily'); }
  const few = need((await h.get(MILESTONES)).body, 'early', 'subscribers');
  assert.equal(few.on, null);
  assert.match(few.note, /no date/);
});

test('without the connection the page says what it needs it for, and still shows what is public', async (t) => {
  const channel = agentDesk({ subs: 600, views: 1234 });
  const h = await app(t, NOW, channel, [fakeVideo(channel, '2027-03-01T20:00:00Z', { likes: 12, comments: 3 }), fakeVideo(channel, '2027-01-05T20:00:00Z', { likes: null, comments: null })]);
  const { body } = await h.get(MILESTONES);
  const hours = need(body, 'full', 'hours');
  assert.deepEqual([body.partner.connected, hours.now, hours.reached], [false, null, false]);
  assert.match(hours.note, /not connected to Google/);
  assert.equal(need(body, 'early', 'subscribers').reached, true);
  assert.deepEqual([need(body, 'early', 'uploads').now, need(body, 'early', 'uploads').reached], [2, false]);
  assert.deepEqual(['subscribers', 'views', 'uploads', 'likes', 'hours', 'comments'].map((key) => kind(body, key).count), [600, 1234, 2, 12, null, 3]);
  assert.equal(kind(body, 'views').reached[0].on, null);
  assert.match(kind(body, 'views').note, /not connected to Google/);
});

test('milestones: each with the day it was reached, the next one, and no guessed day', async (t) => {
  const channel = agentDesk({ subs: 12, views: 260 });
  const videos = [fakeVideo(channel, '2027-03-05T20:00:00Z', { likes: 2 }), fakeVideo(channel, '2027-03-10T03:00:00Z', { likes: 1 })];
  const h = await app(t, NOW, channel, videos, { life: [
    { day: '2027-03-05', views: 60, gained: 1, likes: 1, minutes: 30 }, { day: '2027-03-06', views: 40, gained: 0, minutes: 40 },
    { day: '2027-03-08', views: 100, gained: 10, lost: 1, likes: 2, minutes: 600 },
  ] });
  await connectChannel(h);
  const { body } = await h.get(MILESTONES);
  assert.deepEqual(kind(body, 'views').reached, [{ at: 250, on: null }, { at: 100, on: '2027-03-06' }]); // the public count is ahead of Analytics
  assert.match(kind(body, 'views').note, /late/);
  assert.deepEqual([kind(body, 'views').previous, kind(body, 'views').next], [250, 500]);
  assert.deepEqual(kind(body, 'subscribers').reached, [{ at: 10, on: '2027-03-08' }, { at: 1, on: '2027-03-05' }]);
  assert.equal(kind(body, 'subscribers').note, null);
  assert.deepEqual(kind(body, 'uploads').reached, [{ at: 1, on: '2027-03-06' }]); // Manila's day
  assert.deepEqual([kind(body, 'hours').count, kind(body, 'hours').reached], [11, [{ at: 10, on: '2027-03-08' }, { at: 1, on: '2027-03-06' }]]);
  assert.deepEqual([kind(body, 'comments').count, kind(body, 'comments').reached, kind(body, 'comments').next], [0, [], 1]);
  assert.equal(body.channel.title, 'Agent Desk');
});

test('a day Analytics has not counted yet comes from our own daily counts, only when we saw it happen', async (t) => {
  const channel = agentDesk({ subs: 60, views: 90 }), h = await app(t, NOW, channel, []);
  await h.send('POST', '/api/channels', { input: channel.id });
  h.clock.advance(DAY);
  Object.assign(channel, { views: 120, subs: 70 });
  await h.app.jobs.run('daily');
  const { body } = await h.get(MILESTONES);
  assert.deepEqual(kind(body, 'views').reached, [{ at: 100, on: '2027-03-21' }]);
  assert.ok(kind(body, 'subscribers').reached.every((m: any) => m.on === null), '50 was passed before we counted');
});

test('one report that fails is named and does not take the rest along; a new look asks again', async (t) => {
  const channel = agentDesk(), video = fakeVideo(channel, '2026-06-01T12:00:00Z');
  const google: Google = { rows: daily(video, END, 28, { minutes: 600 }), life: [{ day: END, minutes: 700 }], fails: 'insightTrafficSourceType' };
  const h = await app(t, NOW, channel, [video], google);
  await connectChannel(h);
  let body = (await h.get(MILESTONES)).body;
  assert.match(need(body, 'full', 'hours').note, /answered 500/);
  assert.equal(body.partner.connected, true, 'a failed report is no reason to connect again');
  assert.equal(kind(body, 'hours').count, 11);
  google.fails = undefined;
  body = (await h.get(MILESTONES)).body;
  assert.equal(need(body, 'full', 'hours').now, 280);
  const asked = h.calls.length;
  await h.get(MILESTONES);
  assert.equal(h.calls.length, asked, 'kept: the page asks Google and YouTube nothing');
  await h.send('DELETE', '/api/analytics/connection');
  assert.equal(need((await h.get(MILESTONES)).body, 'full', 'hours').now, null, 'gone with the connection');
});

test('a channel with many videos stays within the size YouTube allows for one report', async (t) => {
  const channel = agentDesk(), videos = Array.from({ length: 240 }, () => fakeVideo(channel, '2025-06-01T12:00:00Z'));
  const h = await app(t, NOW, channel, videos, { rows: videos.map((v) => ({ day: END, video: v.id, minutes: 60 })) });
  await connectChannel(h);
  assert.equal(need((await h.get(MILESTONES)).body, 'full', 'hours').now, 240);
});

test('one good day is no pace', async (t) => {
  const channel = agentDesk(), video = fakeVideo(channel, '2026-06-01T12:00:00Z');
  const h = await app(t, NOW, channel, [video], { rows: [{ day: END, video: video.id, minutes: 12_000 }] });
  await connectChannel(h);
  const hours = need((await h.get(MILESTONES)).body, 'early', 'hours');
  assert.deepEqual([hours.now, hours.on], [200, null]);
  assert.match(hours.note, /^Too little data for a date: hours came in on 1 of the last 28 days/);
});

test('a missing daily count hides the day, and so does a subscriber count that may have been there before', async (t) => {
  const channel = agentDesk({ subs: 99, views: 90 }), h = await app(t, NOW, channel, []);
  await h.send('POST', '/api/channels', { input: channel.id });
  h.clock.advance(5 * DAY);
  Object.assign(channel, { views: 120 });
  await h.app.jobs.run('daily');
  h.clock.advance(DAY);
  Object.assign(channel, { subs: 101 });
  await h.app.jobs.run('daily');
  const { body } = await h.get(MILESTONES);
  assert.deepEqual([kind(body, 'views').reached[0], kind(body, 'subscribers').reached[0]], [{ at: 100, on: null }, { at: 100, on: null }]);
});

test('a video that came out since the list was read counts a day later, also while my channel is not followed', async (t) => {
  const channel = agentDesk(), videos = [fakeVideo(channel, '2027-03-01T12:00:00Z')], h = await app(t, NOW, channel, videos);
  assert.equal(need((await h.get(MILESTONES)).body, 'early', 'uploads').now, 1);
  h.clock.advance(2 * DAY);
  videos.push(fakeVideo(channel, '2027-03-21T12:00:00Z'));
  assert.equal(need((await h.get(MILESTONES)).body, 'early', 'uploads').now, 2);
});

test('likes of a deleted video do not make a milestone of my public videos', async (t) => {
  const channel = agentDesk(), h = await app(t, NOW, channel, [fakeVideo(channel, '2027-03-05T20:00:00Z', { likes: 3 })], { life: [{ day: '2027-03-06', likes: 103 }] });
  await connectChannel(h);
  const likes = kind((await h.get(MILESTONES)).body, 'likes');
  assert.deepEqual([likes.count, likes.reached.map((m: any) => m.at), likes.next], [3, [1], 10]);
});

test('no public video yet', async (t) => {
  const h = await app(t, NOW, agentDesk({ subs: 0 }), []);
  await connectChannel(h);
  const { status, body } = await h.get(MILESTONES);
  assert.equal(status, 200);
  assert.deepEqual([need(body, 'full', 'hours').now, need(body, 'full', 'hours').on], [0, null]);
  assert.match(need(body, 'full', 'hours').note, /no public video yet/);
});
