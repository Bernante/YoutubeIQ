import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-18T12:00:00.000Z';
const DAY = 86_400_000;

/** `search` answers search.list for a phrase: channels for a channel search, else videos. */
async function setup(channels: FakeChannel[], opts: { videos?: FakeVideo[]; search?: (q: string) => FakeVideo[]; found?: FakeChannel[] } = {}) {
  const youtube = fakeYouTube(channels, opts.videos);
  const asked: string[] = [];
  const h = await startTestApp({ now: NOW, fixtures: (url, init) => {
    if (url.pathname !== '/youtube/v3/search') return youtube(url, init);
    const q = url.searchParams.get('q')!;
    asked.push(q);
    return { items: url.searchParams.get('type') === 'channel' ? (opts.found ?? []).map((c) => ({ id: { channelId: c.id } }))
      : (opts.search?.(q) ?? []).map((v) => ({ id: { videoId: v.id }, snippet: { channelId: v.channelId } })) };
  } });
  const track = async (...list: FakeChannel[]) => { for (const c of list) await h.send('POST', '/api/channels', { input: c.id }); };
  /** One more day: the channels grow by `views` and `subs`, and the daily job counts them. */
  const nextDay = async (views: number, subs = 0) => {
    for (const c of channels) { c.views += views; c.subs += subs; }
    h.clock.advance(DAY);
    await h.app.jobs.run('daily');
  };
  return { h, asked, track, nextDay, used: async () => (await h.get('/api/keywords/limit')).body.used };
}

test('Compare counts from our own daily totals: a week against the week before, and 30 days at most', async (t) => {
  const rival = fakeChannel(2, '@rival', 'Rival');
  const { h, track, nextDay } = await setup([rival]);
  t.after(h.close);
  await track(rival);
  for (let i = 0; i < 7; i++) await nextDay(100);
  for (let i = 0; i < 7; i++) await nextDay(200);
  const { status, body } = await h.get(`/api/competitors?ids=${rival.id}`);
  assert.equal(status, 200);
  const [channel] = body.channels;
  assert.deepEqual(Object.keys(channel.periods), ['7days', '30days']);
  assert.deepEqual([body.until, channel.since], ['2027-01-01', '2026-12-18']); // tracked for 14 days: the 30 days hold only those
  const { series, ...week } = channel.periods['7days'].views;
  assert.deepEqual(week, { value: 1_400, perDay: 200, growthPct: 100 });
  assert.deepEqual(series, [...Array(7).fill(100), ...Array(7).fill(200)]);
  const month = channel.periods['30days'].views;
  assert.deepEqual([month.value, month.perDay, month.growthPct], [2_100, 150, null]);
});

test('a channel counted for less than two weeks has no growth yet, rather than a wrong one', async (t) => {
  const rival = fakeChannel(2, '@rival');
  const { h, track, nextDay } = await setup([rival]);
  t.after(h.close);
  await track(rival);
  for (let i = 0; i < 10; i++) await nextDay(100);
  const { views } = (await h.get(`/api/competitors?ids=${rival.id}`)).body.channels[0].periods['7days'];
  assert.deepEqual([views.value, views.growthPct], [700, null]);
});

test('a channel YouTube stopped giving counts for has no growth, as its last week is not this one', async (t) => {
  const [gone, rival] = [fakeChannel(2, '@gone'), fakeChannel(3, '@rival')];
  const { h, track, nextDay } = await setup([gone, rival]);
  t.after(h.close);
  await track(gone, rival);
  for (let i = 0; i < 16; i++) await nextDay(100);
  await h.app.store.run("DELETE FROM channel_snapshots WHERE channel_id = $1 AND taken_at > '2026-12-30'", [gone.id]);
  const { body } = await h.get(`/api/competitors?ids=${gone.id},${rival.id}`);
  assert.deepEqual(body.channels.map((c: any) => c.periods['7days'].views.growthPct), [null, 0]);
});

test('Compare lists my channel first', async (t) => {
  const [mine, rival] = [fakeChannel(1, '@agentdesk', 'Agent Desk'), fakeChannel(2, '@rival', 'A Rival')];
  const { h, track } = await setup([mine, rival]);
  t.after(h.close);
  await track(rival, mine);
  const { body } = await h.get(`/api/competitors?ids=${rival.id}`);
  assert.deepEqual(body.channels.map((c: any) => [c.title, c.isMine, c.periods['7days'].views.value]), [['Agent Desk', true, 0], ['A Rival', false, 0]]);
});

test('a channel search shows subscribers, views and average views; growth only for channels we count daily', async (t) => {
  const [known, fresh] = [fakeChannel(2, '@known', 'Known'), fakeChannel(3, '@fresh', 'Fresh')]; // 100,000 and 150,000 views; 20 and 30 videos
  const { h, track, nextDay } = await setup([known, fresh], { found: [fresh, known] });
  t.after(h.close);
  await track(known);
  for (let i = 0; i < 7; i++) await nextDay(1_000, 20);
  const { body } = await h.get('/api/channels/discover?q=ai');
  const row = ({ title, subscribers, views, avgViews, viewsGrowth7d, viewsGrowth30d, subsGrowth7d, tracked }: any) => [title, subscribers, views, avgViews, viewsGrowth7d, viewsGrowth30d, subsGrowth7d, tracked];
  assert.deepEqual(body.channels.map(row), [
    ['Fresh', 3_140, 157_000, 5_233, null, null, null, false],
    ['Known', 2_140, 107_000, 5_350, 7, null, 7, true],
  ]);
  assert.equal(body.searchesLeft, 99);
});

test('without a phrase the Channels tab searches my own topics, once; without topics it asks for them', async (t) => {
  const found = fakeChannel(2, '@found', 'Found');
  const { h, asked, used } = await setup([found], { found: [found] });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/channels/discover')).body, { channels: [], topics: [], searchesLeft: 100 });
  await h.send('POST', '/api/settings/topics', { topics: ['AI Agents', 'Claude Code'] });
  for (let i = 0; i < 2; i++) {
    const { body } = await h.get('/api/channels/discover');
    assert.deepEqual([body.channels.map((c: any) => c.title), body.topics], [['Found'], ['AI Agents', 'Claude Code']]);
  }
  assert.deepEqual([asked, await used()], [['ai agents|claude code'], 1]);
});

/** A tracked competitor, and channels that came up in my searches: `search` runs one keyword search. */
async function suggestions() {
  const [mine, tracked, often, once, twice] = [fakeChannel(1, '@agentdesk'), fakeChannel(2, '@tracked'), fakeChannel(3, '@often', 'Often'), fakeChannel(4, '@once', 'Once'), fakeChannel(5, '@twice', 'Twice')];
  const v = (c: FakeChannel) => fakeVideo(c, '2026-12-10T00:00:00Z', { views: 1_000 });
  const seen = v(often), cooking = [v(twice), v(twice)];
  const results: Record<string, FakeVideo[]> = { 'ai agents': [v(mine), v(tracked), v(once), seen], 'ai agents course': [v(mine), v(tracked), seen], cooking, [cooking[0].title.toLowerCase()]: cooking };
  const s = await setup([mine, tracked, often, once, twice], { videos: [...new Set(Object.values(results).flat())], search: (q) => results[q] ?? [] });
  await s.track(tracked);
  const list = async () => (await s.h.get('/api/channels/suggested')).body;
  return { ...s, often, twice, cooking, list, titles: async () => (await list()).channels.map((c: any) => c.title), search: (q: string) => s.h.get('/api/keywords?q=' + encodeURIComponent(q)) };
}

test('suggested competitors came up at least twice in my searches and are not tracked; the list says why and costs no search', async (t) => {
  const { h, search, list, used } = await suggestions();
  t.after(h.close);
  assert.deepEqual(await list(), { channels: [], dismissed: 0 });
  for (const q of ['cooking', 'ai agents', 'ai agents course']) await search(q);
  const before = await used();
  const { channels } = await list();
  assert.deepEqual(channels.map((c: any) => [c.title, c.why, c.subscribers, c.avgViews]), [
    ['Often', { videos: 1, searches: ['ai agents', 'ai agents course'], topics: [] }, 3_000, 5_000], // one video, found by two searches
    ['Twice', { videos: 2, searches: ['cooking'], topics: [] }, 5_000, 5_000],
  ]);
  assert.equal(await used(), before);
});

test('a suggestion that shares my topics comes first and names them', async (t) => {
  const { h, search, list } = await suggestions();
  t.after(h.close);
  for (const q of ['cooking', 'ai agents', 'ai agents course']) await search(q);
  await h.send('POST', '/api/settings/topics', { topics: ['Cooking', 'Gardening'] });
  assert.deepEqual((await list()).channels.map((c: any) => [c.title, c.why.topics]), [['Twice', ['Cooking']], ['Often', []]]);
});

test('searches on Videos and Shorts count too, and the same phrase on two pages is one search', async (t) => {
  const { h, search, list } = await suggestions();
  t.after(h.close);
  await search('cooking');
  await h.get('/api/outliers/search?q=cooking&kind=video');
  assert.deepEqual((await list()).channels.map((c: any) => [c.title, c.why]), [['Twice', { videos: 2, searches: ['cooking'], topics: [] }]]);
  await search('ai agents');
  await h.get('/api/outliers/search?q=ai+agents+course&kind=video');
  assert.deepEqual((await list()).channels[0].why.searches, ['ai agents', 'ai agents course']);
});

test('the words of one video, searched by "Similar", are no search of mine', async (t) => {
  const { h, cooking, search, titles } = await suggestions();
  t.after(h.close);
  assert.equal((await h.get('/api/outliers/similar?video=' + cooking[0].id)).body.videos.length, 1);
  assert.deepEqual(await titles(), []);
  await search('cooking');
  assert.deepEqual(await titles(), ['Twice']);
});

test('a dismissed suggestion stays away until I bring it back', async (t) => {
  const { h, often, twice, search, list, titles } = await suggestions();
  t.after(h.close);
  for (const q of ['cooking', 'ai agents', 'ai agents course']) await search(q);
  const dismissed = '/api/channels/suggested/dismissed';
  for (const c of [often, twice, twice]) assert.deepEqual(await h.send('POST', dismissed, { id: c.id }), { status: 204, body: null });
  assert.deepEqual(await list(), { channels: [], dismissed: 2 });
  await h.send('DELETE', `${dismissed}?id=${twice.id}`);
  assert.deepEqual(await titles(), ['Twice']);
  await h.send('DELETE', dismissed);
  assert.deepEqual([await titles(), (await list()).dismissed], [['Often', 'Twice'], 0]);
  assert.equal((await h.send('POST', dismissed, { id: 'nonsense' })).status, 400);
});

test('a link that adds a channel first shows which one it is; nothing is tracked before I say so', async (t) => {
  const [mine, rival, known] = [fakeChannel(1, '@agentdesk', 'Agent Desk'), fakeChannel(2, '@rival', 'Rival'), fakeChannel(3, '@known', 'Known')];
  const { h, track } = await setup([mine, rival, known]);
  t.after(h.close);
  await track(known);
  const look = async (input: string) => (await h.get('/api/channels/lookup?input=' + encodeURIComponent(input))).body;
  const { channel, tracked } = await look('https://www.youtube.com/@Rival');
  assert.deepEqual([channel.id, channel.title, channel.subscribers, channel.isMine, tracked], [rival.id, 'Rival', 2_000, false, false]);
  assert.deepEqual((await h.get('/api/channels')).body.channels.map((c: any) => c.title), ['Known']);
  const calls = h.calls.length;
  const again = await look('@known');
  assert.deepEqual([again.channel.title, again.tracked, h.calls.length], ['Known', true, calls]); // a tracked one costs nothing
  assert.equal((await look('@agentdesk')).channel.isMine, true);
  assert.equal((await h.get('/api/channels/lookup?input=@nobody')).status, 404);
  assert.equal((await h.get('/api/channels/lookup?input=%3F')).status, 400);
});

test('the first steps know what is there already, and stay away once skipped', async (t) => {
  const [mine, rival] = [fakeChannel(1, '@agentdesk'), fakeChannel(2, '@rival')];
  const { h, track } = await setup([mine, rival]);
  t.after(h.close);
  const steps = async () => (await h.get('/api/setup')).body;
  await track(mine); // my own channel is no competitor
  assert.deepEqual(await steps(), { competitors: 0, topics: 0, skipped: false, analysis: true });
  await h.send('POST', '/api/settings/topics', { topics: ['AI agents', 'Claude Code'] });
  await track(rival);
  assert.deepEqual(await steps(), { competitors: 1, topics: 2, skipped: false, analysis: true });
  assert.deepEqual((await h.send('POST', '/api/settings/setup', { skipped: true })).body, { competitors: 1, topics: 2, skipped: true, analysis: true });
  assert.equal((await steps()).skipped, true);
  assert.equal((await h.send('POST', '/api/settings/setup', { skipped: 'yes' })).status, 400);
});

/** My channel (50,000 views, 1,000 subscribers, 10 videos) and a rival (100,000, 2,000, 20), both tracked; `day` moves on one day with these gains and counts them. */
async function pair() {
  const [mine, rival] = [fakeChannel(1, '@agentdesk', 'Agent Desk'), fakeChannel(2, '@rival', 'Rival')];
  const s = await setup([mine, rival]);
  const day = async (myViews: number, rivalViews: number) => {
    mine.views += myViews;
    rival.views += rivalViews;
    s.h.clock.advance(DAY);
    await s.h.app.jobs.run('daily');
  };
  const compare = async () => (await s.h.get('/api/competitors/pair?with=' + rival.id)).body;
  const lose = (c: FakeChannel, from: string, to: string) => s.h.app.store.run('DELETE FROM channel_snapshots WHERE channel_id = $1 AND day BETWEEN $2 AND $3', [c.id, from, to]);
  return { ...s, mine, rival, day, compare, lose };
}

test('my channel against one competitor: growth from the same day in percent, and what each gained', async (t) => {
  const { h, mine, rival, track, day, compare } = await pair();
  t.after(h.close);
  await track(mine, rival);
  for (let i = 0; i < 7; i++) await day(5_000, 1_000);
  rival.subs += 100;
  rival.videos += 2;
  await day(5_000, 1_000);
  const { you, other, periods } = await compare();
  assert.deepEqual([you, other], [{ id: mine.id, title: 'Agent Desk' }, { id: rival.id, title: 'Rival' }]);
  const { views, subscribers, videos, missing } = periods['7days'];
  // Dec 19 to 26: from 55,000 and 101,000 views.
  assert.deepEqual([views.from, views.to], ['2026-12-19', '2026-12-26']);
  assert.deepEqual(views.you, { total: 90_000, gained: 35_000, perDay: 5_000, growthPct: 63.6 });
  assert.deepEqual(views.other, { total: 108_000, gained: 7_000, perDay: 1_000, growthPct: 6.9 });
  assert.deepEqual(views.line.slice(0, 2), [{ day: '2026-12-19', you: 0, other: 0 }, { day: '2026-12-20', you: 9.1, other: 1 }]);
  assert.equal(views.line.length, 8);
  assert.deepEqual([subscribers.you.gained, subscribers.other.gained, subscribers.other.growthPct], [0, 100, 5]);
  assert.deepEqual([videos.you.total, videos.other.gained], [10, 2]);
  assert.deepEqual(missing, []);
  assert.deepEqual(periods['30days'].missing, [ // tracked for 9 days
    'Your channel has no count for Nov 27 to Dec 17 (21 of 30 days).', 'Rival has no count for Nov 27 to Dec 17 (21 of 30 days).',
  ]);
});

test('a day only one of the two channels was counted is used for neither, and the page says which', async (t) => {
  const { h, mine, rival, track, day, compare, lose } = await pair();
  t.after(h.close);
  await track(mine, rival);
  for (let i = 0; i < 9; i++) await day(1_000, 1_000);
  await lose(rival, '2026-12-20', '2026-12-21');
  await lose(mine, '2026-12-24', '2026-12-24');
  const { views, missing } = (await compare()).periods['7days'];
  assert.deepEqual([views.from, views.to, views.you.gained, views.other.gained], ['2026-12-22', '2026-12-27', 5_000, 5_000]);
  assert.deepEqual(views.line.map((p: any) => p.day), ['2026-12-22', '2026-12-23', '2026-12-25', '2026-12-26', '2026-12-27']);
  assert.deepEqual(missing, ['Your channel has no count for Dec 24 (1 of 8 days).', 'Rival has no count for Dec 20 to Dec 21 (2 of 8 days).']);
});

test('what one of the two channels lacks is left out for both, with the reason', async (t) => {
  const { h, mine, rival, track, day, compare } = await pair();
  t.after(h.close);
  mine.views = 4;
  mine.videos = 3; // too few for a percentage too, but the page shows none for videos
  await track(mine, rival);
  assert.deepEqual((await compare()).periods['7days'].views, null); // one day is no growth
  assert.match((await compare()).periods['7days'].missing.at(-1), /at least 2 days/);
  for (let i = 0; i < 8; i++) await day(1, 1_000);
  await h.app.store.run('UPDATE channel_snapshots SET subscribers = NULL WHERE channel_id = $1', [rival.id]); // hidden
  const { views, subscribers, videos, missing } = (await compare()).periods['7days'];
  assert.equal(subscribers, null);
  assert.deepEqual([views.you, views.other.gained, views.other.growthPct, views.line], [{ total: 12, gained: 7, perDay: 1, growthPct: null }, 7_000, null, []]);
  assert.equal(videos.other.total, 20);
  assert.deepEqual(missing, ['No growth in percent for views: your channel had fewer than 10 on Dec 19.', 'No subscribers: Rival hides them.']);
});

test('two channels whose counts are all gone say so', async (t) => {
  const { h, mine, rival, track, compare } = await pair();
  t.after(h.close);
  await track(mine, rival);
  await h.app.store.run('DELETE FROM channel_snapshots');
  const { views, missing } = (await compare()).periods['30days'];
  assert.deepEqual([views, missing], [null, ['There are no daily counts of the last 30 days for either channel.']]);
});

test('a comparison needs both channels to be counted', async (t) => {
  const { h, mine, rival, track } = await pair();
  t.after(h.close);
  const ask = () => h.get('/api/competitors/pair?with=' + rival.id);
  await track(rival);
  assert.deepEqual(await ask(), { status: 404, body: { error: 'Your own channel has no daily counts yet. Track @agentdesk first.' } });
  await track(mine);
  assert.equal((await ask()).status, 200);
  for (const id of ['UC' + 'x'.repeat(22), mine.id, '']) assert.equal((await h.get('/api/competitors/pair?with=' + id)).status, 404, id);
});

test('Top videos: the compared channels\' videos of the period, by views, speed or date', async (t) => {
  const daysAgo = (n: number) => new Date(Date.parse(NOW) - n * DAY).toISOString();
  const [a, b, c] = [fakeChannel(2, '@a'), fakeChannel(3, '@b'), fakeChannel(4, '@c')];
  const old = fakeVideo(a, daysAgo(40), { views: 900 }), big = fakeVideo(a, daysAgo(20), { views: 500 });
  const fresh = fakeVideo(b, daysAgo(1), { views: 100 }), other = fakeVideo(c, daysAgo(2), { views: 9_000 });
  const { h, track } = await setup([a, b, c], { videos: [old, big, fresh, other] });
  t.after(h.close);
  await track(a, b, c);
  await h.app.jobs.run('hourly');
  const list = async (q: string) => (await h.get(`/api/videos?channels=${a.id},${b.id}&${q}`)).body.videos.map((v: any) => v.id);
  assert.deepEqual(await list('days=30'), [big.id, fresh.id]);
  assert.deepEqual(await list('days=2'), [fresh.id]);
  assert.deepEqual(await list('sort=newest'), [fresh.id, big.id, old.id]);
});
