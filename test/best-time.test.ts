import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { judgeTime, type BestTime } from '../server/best-time.ts';
import { startTestApp, TEST_ENV } from './harness.ts';
import { connectReadOnly } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', HOUR = 3_600_000, DAY = 24 * HOUR; // Monday 21 December, 4:00 in Manila
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const mine = fakeChannel(1, '@agentdesk', 'Agent Desk'), one = fakeChannel(2, '@one', 'One'), two = fakeChannel(3, '@two', 'Two');

async function app(t: TestContext, videos: FakeVideo[], opts: { follow?: FakeChannel[]; report?: () => unknown; now?: string } = {}) {
  const youtube = fakeYouTube([mine, one, two], videos);
  const h = await startTestApp({
    env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' }, now: opts.now ?? NOW,
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl' };
      return url.origin + url.pathname === REPORTS ? opts.report?.() : youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + mine.id)) : url, init);
    },
  });
  t.after(h.close);
  for (const c of opts.follow ?? [mine, one, two]) await h.send('POST', '/api/channels', { input: c.handle });
  await h.app.jobs.run('hourly');
  const read = async (): Promise<BestTime> => (await h.get('/api/best-time')).body;
  return { h, read };
}

/** A video every week at the same time, `weeks` times, the last one before `last`. */
const weekly = (channel: FakeChannel, last: string, weeks: number, views: number) =>
  Array.from({ length: weeks }, (_, i) => fakeVideo(channel, new Date(Date.parse(last) - i * 7 * DAY).toISOString(), { views }));
const cell = (map: BestTime['tracked'], day: number, hour: number) => map.cells.find((c) => c.day === day && c.hour === hour);

test('with few videos of my own the map is that of the channels I follow, by Manila day and hour, and says whose videos each time rests on', async (t) => {
  // Wednesday 18:30 in Manila gets 3 times the usual views on both channels.
  const videos = [one, two].flatMap((c) => [
    ...weekly(c, '2026-12-09T10:30:00Z', 12, 300), ...weekly(c, '2026-12-07T02:00:00Z', 12, 100), ...weekly(c, '2026-12-10T02:00:00Z', 12, 100), ...weekly(c, '2026-12-12T02:00:00Z', 12, 100),
  ]);
  videos.push(fakeVideo(one, '2026-12-05T17:00:00Z', { views: 9000 }), fakeVideo(mine, '2026-12-05T17:00:00Z', { views: 5 }), fakeVideo(one, '2026-12-19T02:00:00Z', { views: 1 }));
  const { read } = await app(t, videos);
  const best = await read();
  assert.deepEqual([best.used, best.timezone, best.slotHours, best.mine.videos, best.mine.cells], ['tracked', 'Asia/Manila', 3, 0, []]);
  assert.deepEqual([best.tracked.videos, best.tracked.channels], [97, 2]); // not mine, and not the one of yesterday
  assert.deepEqual(cell(best.tracked, 3, 18), { day: 3, hour: 18, videos: 24, better: 24, channels: ['One', 'Two'], times: 3, peak: true });
  assert.deepEqual(cell(best.tracked, 1, 9), { day: 1, hour: 9, videos: 24, better: 0, channels: ['One', 'Two'], times: 1, peak: false });
  assert.deepEqual(cell(best.tracked, 0, 0), { day: 0, hour: 0, videos: 1, better: 1, channels: ['One'], times: null, peak: false }, 'one video says nothing, however many views it got');
  assert.equal(cell(best.tracked, 5, 12), undefined, 'an empty time stays empty');

  assert.deepEqual(judgeTime(best, '2026-12-30T12:59:00Z'), { of: 'tracked', score: 100, times: 3, videos: 24, channels: ['One', 'Two'], peak: true });
  assert.deepEqual(judgeTime(best, '2026-12-28T02:00:00Z'), { of: 'tracked', score: 50, times: 1, videos: 24, channels: ['One', 'Two'], peak: false });
  assert.deepEqual([judgeTime(best, '2026-12-26T17:00:00Z'), judgeTime(best, '2027-01-01T05:00:00Z')], [null, null], 'too little data and no data');
});

test('a time that beats the usual only by luck is not a peak', async (t) => {
  // Friday at noon: 3 of 5 videos got twice the usual views, which happens by chance all the time.
  const videos = [...weekly(one, '2026-12-07T02:00:00Z', 30, 100), ...weekly(one, '2026-12-11T04:00:00Z', 5, 200)];
  videos.at(-1)!.views = videos.at(-2)!.views = 90;
  const { read } = await app(t, videos);
  const { tracked } = await read();
  assert.deepEqual(cell(tracked, 5, 12), { day: 5, hour: 12, videos: 5, better: 3, channels: ['One'], times: 2, peak: false });
});

test('a map says when no time on it has enough videos to ever be a peak', async (t) => {
  // 3 of 3 better than usual happens by luck 1 time in 8.
  const { read } = await app(t, [...weekly(one, '2026-12-07T02:00:00Z', 3, 100), ...weekly(one, '2026-12-11T04:00:00Z', 3, 900)]);
  const { tracked } = await read();
  assert.deepEqual([tracked.enough, tracked.cells.map((c) => c.peak)], [false, [false, false]]);
  const { read: more } = await app(t, weekly(one, '2026-12-07T02:00:00Z', 6, 100));
  assert.equal((await more()).tracked.enough, true);
});

test('with 10 videos of my own the map is mine: views in the first 48 hours, compared with my other videos of the same kind', async (t) => {
  const my = (publishedAt: string, views: number, extra: Partial<FakeVideo> = {}) => fakeVideo(mine, publishedAt, { views, ...extra });
  const saturdayNine = [my('2026-12-19T01:00:00Z', 100), my('2026-12-19T01:00:00Z', 200), my('2026-12-19T01:00:00Z', 200)];
  const videos = [
    ...saturdayNine, ...Array.from({ length: 7 }, (_, i) => my(`2026-12-19T04:0${i}:00Z`, 100)),
    my('2026-12-19T04:30:00Z', 5000, { durationSec: 30 }), my('2026-12-19T04:40:00Z', 100_000, { likes: 1 }), // the last one was bought
    my('2026-12-20T10:00:00Z', 7), my('2026-12-10T10:00:00Z', 900),
    ...weekly(one, '2026-12-09T10:30:00Z', 12, 100),
  ];
  const { h, read } = await app(t, videos);
  const early = await read();
  assert.deepEqual([early.used, early.mine.videos, early.mine.left], ['tracked', 0, { ads: 1, young: 12, uncounted: 1, fewOfKind: 0 }]);

  h.clock.advance(10 * HOUR);
  saturdayNine[0].views = 300; // 100 at 43 hours, 300 at 53: 200 at 48
  await h.app.jobs.run('hourly');
  const best = await read();
  assert.deepEqual([best.used, best.mine.videos, best.mine.needed, best.mine.left], ['mine', 10, 10, { ads: 1, young: 1, uncounted: 1, fewOfKind: 1 }]);
  assert.deepEqual(best.mine.cells, [
    { day: 6, hour: 9, videos: 3, better: 3, channels: ['Agent Desk'], times: 2, peak: false }, // 3 of 3 is still luck
    { day: 6, hour: 12, videos: 7, better: 0, channels: ['Agent Desk'], times: 1, peak: false },
  ]);
  assert.equal(judgeTime(best, '2026-12-26T01:30:00Z')?.of, 'mine');
  assert.equal(judgeTime(best, '2026-12-30T10:00:00Z')?.of, 'tracked', 'where I have no videos, the channels I follow still say something');
});

test('views at 48 hours are not guessed from checks far apart', async (t) => {
  const { h, read } = await app(t, [fakeVideo(mine, '2026-12-19T04:00:00Z', { views: 100 })]);
  h.clock.advance(14 * HOUR);
  await h.app.jobs.run('hourly');
  assert.deepEqual((await read()).mine.left, { ads: 0, young: 0, uncounted: 1, fewOfKind: 0 });
});

test('without my channel or any other followed, the answer says what to do', async (t) => {
  const { read } = await app(t, [], { follow: [] });
  const best = await read();
  assert.match(best.mine.note, /connect your channel in Channel Settings/);
  assert.match(best.tracked.note, /You follow no other channel yet/);
  assert.equal(best.hours.status, 'too-little-data');
});

/** YouTube Analytics' views by day up to 18 December: `views` gets the days before that one. */
const daily = (days: number, views: (daysBefore: number) => number) => ({
  columnHeaders: ['day', 'views'].map((name) => ({ name })), rows: Array.from({ length: days }, (_, i) => [new Date(Date.parse('2026-12-18') - i * DAY).toISOString().slice(0, 10), views(i)]),
});

test('views by day of the week come from YouTube Analytics, each week compared with itself, and are kept for a day', async (t) => {
  // 18 December is a Friday. Fridays get twice the views of the other days, and one Tuesday goes wild.
  const { h, read } = await app(t, [], { report: () => daily(90, (i) => (i === 10 ? 100_000 : i % 7 === 0 ? 40 : 20)) });
  assert.deepEqual((await read()).weekdays, { connected: false });
  await connectReadOnly(h);
  const weekdays = (await read()).weekdays as any;
  assert.deepEqual([weekdays.connected, weekdays.end, weekdays.weeks], [true, '2026-12-18', 12]);
  assert.deepEqual(weekdays.days, [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, times: day === 5 ? 1.75 : 0.88 }))); // 160 a week: 22.9 a day
  const asked = h.calls.length;
  await read();
  assert.equal(h.calls.length, asked);
});

test('with under 4 weeks of views, or when Google does not answer, there are no days of the week and the page says why', async (t) => {
  let answer: unknown = daily(90, (i) => (i < 14 ? 50 : 0));
  const { h, read } = await app(t, [], { report: () => answer });
  await connectReadOnly(h);
  const few = (await read()).weekdays as any;
  assert.deepEqual([few.weeks, few.days], [2, []]);
  assert.match(few.note, /Too little data: 2 weeks/);
  h.clock.advance(DAY);
  answer = Response.json({ error: { message: 'down' } }, { status: 503 });
  assert.match(((await read()).weekdays as any).error, /503/);
});
