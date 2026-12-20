import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';
import { connect, ENV, fakeVidiq, vidiqFixture } from './fake-vidiq.ts';

// Captured from app.vidiq.com on 2026-12-20 (its web API, in the reply shape the MCP tools publish in tools_list.json):
// two years of daily totals of four channels, and the two channel searches behind the Channels tab for "claude code".
const DAYS: Record<string, { title: string; days: [string, number, number, number][] }> = vidiqFixture('competitor-days');
const BY_NAME = vidiqFixture('vidiq_channel_search_name');
const BY_TOPIC = vidiqFixture('vidiq_channel_search');
const BALANCE = vidiqFixture('vidiq_balance'); // Free plan
const NOW = '2026-12-20T02:55:00Z';
const [MINE, DUNCAN, GENAI, ETHAN] = ['UCpbgloPu2UqmfGUVGLj4VXQ', 'UC37JpWP5PxLSma2lh79HU9A', 'UCBrKH4PFz06xCHEWd1k9VBQ', 'UCaC9B0wDQKkQpUGVjaNNkIQ'];

const channel = (id: string, handle: string): FakeChannel => ({ id, handle, title: DAYS[id].title, subs: 100, views: 1000, videos: 10 });
const CHANNELS = [channel(MINE, '@agentdesk'), channel(DUNCAN, '@duncanrogoff'), channel(GENAI, '@genaiunplugged'), channel(ETHAN, '@ethannelson')];

const history = ({ channelId }: { channelId: string }) => ({ structuredContent: {
  channelId, title: DAYS[channelId].title, dailyStats: DAYS[channelId].days.map(([date, subscribers, views, videos]) => ({ date, subscribers, views, videos })),
} });

async function connectedApp(tools: Record<string, unknown> = {}, { plan = 'Free', now = NOW, channels = CHANNELS, videos = [] as FakeVideo[] } = {}) {
  const balance = structuredClone(BALANCE);
  balance._meta.widgetData.planName = plan;
  const vidiq = fakeVidiq({ tools: {
    vidiq_balance: balance, vidiq_channel_stats: history,
    vidiq_channel_search: (args: { channelTitle?: string }) => (args.channelTitle ? BY_NAME : BY_TOPIC), ...tools,
  } });
  const youtube = fakeYouTube(channels, videos);
  const h = await startTestApp({ env: ENV, now, fixtures: async (url, init) => (await vidiq.responder(url, init)) ?? youtube(url, init) });
  await connect(h, vidiq);
  const calls = (name: string) => vidiq.state.calls.filter((c) => c.name === name).map((c) => c.args);
  const track = async (...ids: string[]) => { for (const id of ids) await h.send('POST', '/api/channels', { input: id }); };
  return { h, vidiq, calls, track };
}
const ids = (list: { id: string }[]) => list.map((c) => c.id);

test('Compare shows the numbers of vidIQ\'s Competitors page, my channel first', async (t) => {
  const { h, track, calls } = await connectedApp();
  t.after(h.close);
  await track(DUNCAN, GENAI, ETHAN, MINE);
  await h.send('POST', '/api/settings/vidiq-limit', { limit: 100 });
  const { status, body } = await h.get(`/api/competitors?ids=${DUNCAN},${GENAI},${ETHAN}&today=2026-12-20`);
  assert.equal(status, 200);
  assert.deepEqual(ids(body.channels), [MINE, DUNCAN, GENAI, ETHAN]);
  const row = (period: string, metric: string) => body.channels.map((c: any) => { const { value, growthPct } = c.periods[period][metric]; return [value, growthPct]; });
  // The page that day: 9K, 4M (up 124%), 366K (down 10%), 38K (down 57%); daily totals end a few hours later than its own (9,276 for 9,007; 39,008 for 38,347).
  assert.deepEqual(row('60days', 'views'), [[9276, null], [4_011_558, 124.1], [365_728, -10], [39_008, -56.5]]);
  // 12 months: 11, 83K, 16K, 1.2K.
  assert.deepEqual(row('year', 'subscribers').map(([v]: number[]) => v), [11, 83_400, 16_133, 1200]);
  const growth = body.channels[1].periods['60days'].views;
  assert.equal(growth.series.length, 24);
  assert.equal(body.channels[0].periods['60days'].views.series.filter((g: number | null) => g === null).length > 12, true, 'no line before my channel existed');
  assert.deepEqual(calls('vidiq_channel_stats').map((a) => a.channelId), [MINE, DUNCAN, GENAI, ETHAN]);
  assert.ok(calls('vidiq_channel_stats')[0].from as string <= '2024-12-20', 'two years back');
});

test('Averages divide the growth by the days of the period', async (t) => {
  const { h, track } = await connectedApp();
  t.after(h.close);
  await track(DUNCAN);
  const { body } = await h.get(`/api/competitors?ids=${DUNCAN}&today=2026-12-20`);
  // 4,046,749 views in 60 days; 24 videos in 30.
  assert.equal(body.channels[0].periods['60days'].views.perDay, 67_445.8);
  assert.equal(body.channels[0].periods['30days'].videos.perDay, 0.8);
});

test('a channel\'s history costs credits once a month: our own daily counts continue it', async (t) => {
  const channels = structuredClone(CHANNELS);
  const { h, track, calls, vidiq } = await connectedApp({}, { channels });
  t.after(h.close);
  await track(DUNCAN);
  const get = async (today: string) => (await h.get(`/api/competitors?ids=${DUNCAN}&today=${today}`)).body.channels[0].periods['30days'].views.value;
  const before = await get('2026-12-20');
  for (let i = 0; i < 5; i++) {
    h.clock.advance(86_400_000);
    channels[1].views = 22_000_000 + i;
    await h.app.jobs.run('daily');
  }
  assert.ok(await get('2026-12-25') > before);
  assert.equal(calls('vidiq_channel_stats').length, 1);
  h.clock.set('2027-01-21T12:00:00Z');
  vidiq.state.access.clear(); // the hourly token ended long ago; the refresh token still works
  await get('2027-01-21');
  assert.equal(calls('vidiq_channel_stats').length, 2);
});

test('past the credit limit, or without vidIQ, Compare falls back to our own counts and says so', async (t) => {
  const { h, track } = await connectedApp();
  t.after(h.close);
  await h.send('POST', '/api/settings/vidiq-limit', { limit: 5 });
  await track(DUNCAN, GENAI);
  const { body } = await h.get(`/api/competitors?ids=${DUNCAN},${GENAI}&today=2026-12-20`);
  assert.equal(body.notice, 'Daily vidIQ credit limit reached.');
  assert.deepEqual(body.channels.map((c: any) => [c.source, c.periods['60days'].views.value]), [['vidiq', 4_011_558], ['own', 0]]);

  await h.send('DELETE', '/api/vidiq/connection');
  const own = (await h.get(`/api/competitors?ids=${DUNCAN}&today=2026-12-20`)).body;
  assert.deepEqual([own.notice, own.channels[0].source], ["vidIQ not connected: numbers are youtubeIQ's own", 'own']);
  assert.equal((await h.get('/api/competitors?today=tomorrow')).status, 400);
});

const names = (body: any) => body.channels.map((c: any) => c.title);

test('the Channels tab shows vidIQ\'s channels for a phrase: name matches first, 6 open and the rest blurred on Free', async (t) => {
  const { h, calls, track } = await connectedApp();
  t.after(h.close);
  await track(DUNCAN);
  const { status, body } = await h.get('/api/channels/discover?q=Claude%20Code&viewCountMin=5000');
  assert.equal(status, 200);
  // The six open cards of vidIQ's page that day, in its order.
  assert.deepEqual(names(body).slice(0, 6), ['Duncan Rogoff | Learn Claude Code', 'Claude Code', 'Hashing | Learn Claude Code', 'Claude Code Live News',
    'Jimi Barkway | Learn Claude Code', 'Claude Code & Everything AI']);
  assert.deepEqual([body.source, body.free, body.open, body.channels.length], ['vidiq', true, 6, 8]);
  const { title, subscribers, views, subsGrowth30d, tracked, thumbnail } = body.channels[0];
  assert.deepEqual({ title, subscribers, views, subsGrowth30d, tracked, thumbnail }, {
    title: 'Duncan Rogoff | Learn Claude Code', subscribers: 115_000, views: 21_235_887, subsGrowth30d: 15, tracked: true, thumbnail: `https://yt3.example/${DUNCAN}.jpg`,
  });
  // One paid search: a second would only fill blurred cards. The filter is locked on Free.
  assert.deepEqual(calls('vidiq_channel_search'), [{
    query: 'claude code', country: ['US', 'GB', 'CA', 'AU'], languages: ['en'], nicheConfidenceMin: 0, limit: 12, channelTitle: 'claude code', channelTitleMatch: 'fuzzy',
  }]);
});

test('with fewer than 6 name matches, channels on the topic follow them, none twice', async (t) => {
  const few = { structuredContent: { channels: BY_NAME.structuredContent.channels.slice(0, 2) } };
  const both = { structuredContent: { channels: [BY_NAME.structuredContent.channels[0], ...BY_TOPIC.structuredContent.channels] } };
  const { h, calls } = await connectedApp({ vidiq_channel_search: (a: any) => (a.channelTitle ? few : both) });
  t.after(h.close);
  const { body } = await h.get('/api/channels/discover?q=claude%20code');
  assert.deepEqual(names(body).slice(0, 4), ['Duncan Rogoff | Learn Claude Code', 'Claude Code', 'Paneherd', 'Ethan Nelson']);
  assert.deepEqual([body.channels.length, body.open, calls('vidiq_channel_search').length], [12, 6, 2]);
});

test('Breakout and my channel\'s topics: one search by topic', async (t) => {
  const { h, calls } = await connectedApp();
  t.after(h.close);
  assert.equal((await h.get('/api/channels/discover')).status, 400, 'no topics yet');
  await h.send('POST', '/api/settings/topics', { topics: ['AI Agents', 'Claude Code'] });
  const { body } = await h.get('/api/channels/discover?breakout=1');
  assert.equal(body.channels.length, 12);
  assert.deepEqual(calls('vidiq_channel_search'), [{
    query: 'ai agents, claude code', country: ['US', 'GB', 'CA', 'AU'], languages: ['en'], breakoutChannel: true, nicheConfidenceMin: 0, limit: 12,
  }]);
});

test('on a paid plan every channel is open and the filters go to vidIQ', async (t) => {
  const { h, calls } = await connectedApp({}, { plan: 'Boost' });
  t.after(h.close);
  const { body } = await h.get('/api/channels/discover?q=claude%20code&subscriberCountMin=1000&subsGrowth30dMin=5&type=long&faceless=true&language=es&publishedAfter=2026-01-01&country=ES,MX');
  assert.deepEqual([body.channels.length, body.open, body.free], [18, 18, false]); // 6 by name + 12 by topic
  const { channelTitle, channelTitleMatch, ...args } = calls('vidiq_channel_search')[0];
  assert.deepEqual(args, {
    query: 'claude code', country: ['ES', 'MX'], languages: ['es'], subscriberCountMin: 1000, subsGrowth30dMin: 5, channelType: ['long'],
    faceless: true, publishedAfter: '2026-01-01', nicheConfidenceMin: 0, limit: 50,
  });
  for (const bad of ['viewCountMin=lots', 'type=podcast', 'language=english', 'publishedAfter=2026', 'country=Spain']) {
    assert.equal((await h.get('/api/channels/discover?q=x&' + bad)).status, 400, bad);
  }
});

test('without vidIQ the Channels tab shows the tracked channels and says why', async (t) => {
  const h = await startTestApp({ env: ENV, fixtures: fakeYouTube(CHANNELS) });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: DUNCAN });
  const { body } = await h.get('/api/channels/discover');
  assert.deepEqual([names(body), body.channels[0].tracked, body.notice], [['Duncan Rogoff | Learn Claude Code'], true, "vidIQ not connected: numbers are youtubeIQ's own"]);
  assert.deepEqual((await h.get('/api/channels/suggested')).body, { channels: [], notice: 'Connect vidIQ in Settings to see this list.' });
});

test('tracking and removing a competitor follows and unfollows it on vidIQ, never my own channel', async (t) => {
  const { h, calls } = await connectedApp();
  t.after(h.close);
  assert.equal((await h.send('POST', '/api/channels', { input: DUNCAN })).status, 201);
  await h.send('POST', '/api/channels', { input: MINE });
  await h.send('POST', '/api/channels/bulk', { text: `${GENAI}\n${ETHAN}\nnope!` });
  assert.equal((await h.send('DELETE', '/api/channels/' + DUNCAN)).status, 204);
  assert.equal((await h.send('DELETE', '/api/channels/' + MINE)).status, 204);
  assert.deepEqual(calls('vidiq_update_competitors'), [
    { youtubeChannelId: MINE, follow: [DUNCAN] }, { youtubeChannelId: MINE, follow: [GENAI] }, { youtubeChannelId: MINE, follow: [ETHAN] },
    { youtubeChannelId: MINE, unfollow: [DUNCAN] },
  ]);
});

test('with two channels on vidIQ, competitors go to the one that is mine here', async (t) => {
  const { h, calls, track } = await connectedApp({ vidiq_user_channels: { structuredContent: { channels: [{ channelId: GENAI, title: 'Other', handle: '@other' }, { channelId: MINE, title: 'Agent Desk', handle: '@agentdesk' }] } } });
  t.after(h.close);
  await track(MINE, DUNCAN);
  assert.deepEqual(calls('vidiq_update_competitors'), [{ youtubeChannelId: MINE, follow: [DUNCAN] }]);
});

test('at vidIQ\'s plan limit the channel is still tracked here, with vidIQ\'s own words', async (t) => {
  const { h } = await connectedApp({ vidiq_update_competitors: { isError: true, content: [{ type: 'text', text: 'You have reached your limit of 3 competitors.' }] } });
  t.after(h.close);
  const added = await h.send('POST', '/api/channels', { input: DUNCAN });
  assert.deepEqual([added.status, added.body.vidiq], [201, 'vidIQ: You have reached your limit of 3 competitors.']);
  assert.equal((await h.send('POST', '/api/channels/bulk', { text: GENAI })).body.vidiq, 'vidIQ: You have reached your limit of 3 competitors.');
  const removed = await h.send('DELETE', '/api/channels/' + DUNCAN);
  assert.deepEqual([removed.status, removed.body], [200, { vidiq: 'vidIQ: You have reached your limit of 3 competitors.' }]);
  assert.deepEqual(ids((await h.get('/api/channels')).body.channels), [GENAI]);
});

test('the daily job tracks competitors added on vidIQ\'s site, for no credits', async (t) => {
  const { h, calls, track } = await connectedApp({ vidiq_list_competitors: { structuredContent: { competitors: [{ channelId: DUNCAN, title: 'Duncan' }, { channelId: GENAI }] } },
    vidiq_daily_credits_claim: vidiqFixture('vidiq_daily_credits_claim') });
  t.after(h.close);
  await track(GENAI);
  await h.app.jobs.run('daily');
  assert.deepEqual(ids((await h.get('/api/channels')).body.channels).sort(), [DUNCAN, GENAI].sort());
  assert.deepEqual(calls('vidiq_list_competitors'), [{ youtubeChannelId: MINE }]);
  assert.equal((await h.get('/api/vidiq/credits')).body.used, 0);
});

test('a channel removed here while vidIQ refuses the unfollow stays removed, and the daily job asks vidIQ again', async (t) => {
  let down = true;
  const followed = { structuredContent: { competitors: [{ channelId: DUNCAN }] } };
  const { h, calls, track } = await connectedApp({ vidiq_list_competitors: followed, vidiq_daily_credits_claim: vidiqFixture('vidiq_daily_credits_claim'),
    vidiq_update_competitors: (a: any) => (a.unfollow && down ? { isError: true, content: [{ type: 'text', text: 'Try again later.' }] } : followed) });
  t.after(h.close);
  const tracked = async () => ids((await h.get('/api/channels')).body.channels);
  await track(DUNCAN);
  await h.send('DELETE', '/api/channels/' + DUNCAN);
  await h.app.jobs.run('daily');
  assert.deepEqual(await tracked(), []);
  down = false;
  h.clock.advance(86_400_000);
  await h.app.jobs.run('daily');
  assert.equal(calls('vidiq_update_competitors').filter((a) => a.unfollow).length, 3);
  // Followed again on vidIQ later: tracked here again.
  h.clock.advance(86_400_000);
  await h.app.jobs.run('daily');
  assert.deepEqual(await tracked(), [DUNCAN]);
});

test('suggested competitors: vidIQ\'s channels similar to mine, without the tracked ones', async (t) => {
  const similar = (channelId: string, channelTitle: string) => ({ channelId, channelTitle, subscriberCount: 1460, viewCount: 99_000, subsGrowth30d: 4, viewsGrowth30d: 9,
    niches: 'AI Automation Tutorials', languages: 'en', country: 'US', avgViews: 500, channelType: 'long', isFaceless: null });
  const { h, calls, track } = await connectedApp({ vidiq_similar_channels: { structuredContent: { similarChannels: [similar(DUNCAN, 'Duncan'), similar(ETHAN, 'Ethan Nelson')] } } });
  t.after(h.close);
  await track(DUNCAN);
  const { body } = await h.get('/api/channels/suggested');
  assert.deepEqual(body.channels.map((c: any) => [c.id, c.title, c.subscribers, c.views]), [[ETHAN, 'Ethan Nelson', 1460, 99_000]]);
  assert.deepEqual(calls('vidiq_similar_channels'), [{ channelId: MINE, size: 10 }]);
});

test('Top videos: the compared channels\' videos of the period, by views, speed or date', async (t) => {
  const daysAgo = (n: number) => new Date(Date.parse(NOW) - n * 86_400_000).toISOString();
  const old = fakeVideo(CHANNELS[1], daysAgo(40), { views: 900 }), big = fakeVideo(CHANNELS[1], daysAgo(20), { views: 500 });
  const fresh = fakeVideo(CHANNELS[2], daysAgo(1), { views: 100 }), other = fakeVideo(CHANNELS[3], daysAgo(2), { views: 9_000 });
  const { h, track } = await connectedApp({}, { videos: [old, big, fresh, other] });
  t.after(h.close);
  await track(DUNCAN, GENAI, ETHAN);
  await h.app.jobs.run('hourly');
  const list = async (q: string) => ids((await h.get(`/api/videos?channels=${DUNCAN},${GENAI}&${q}`)).body.videos);
  assert.deepEqual(await list('days=30'), [big.id, fresh.id]);
  assert.deepEqual(await list('days=2'), [fresh.id]);
  assert.deepEqual(await list('sort=newest'), [fresh.id, big.id, old.id]);
});

test('two requests at the same moment pay for one vidIQ call', async (t) => {
  const slow = async (args: { channelId: string }) => { await new Promise((done) => setTimeout(done, 300)); return history(args); };
  const { h, calls, track } = await connectedApp({ vidiq_channel_stats: slow });
  t.after(h.close);
  await track(DUNCAN);
  const path = `/api/competitors?ids=${DUNCAN}&today=2026-12-20`;
  const [a, b] = await Promise.all([h.get(path), h.get(path)]);
  assert.deepEqual(a.body, b.body);
  assert.equal(calls('vidiq_channel_stats').length, 1);
  assert.equal((await h.get('/api/vidiq/credits')).body.used, 5);
});
