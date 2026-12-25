import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OWN, startTestApp, TEST_ENV } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const HOUR = 3_600_000;
const NOW = '2026-12-18T20:00:00Z'; // 12:00 Pacific
const hoursBefore = (h: number) => new Date(Date.parse(NOW) - h * HOUR).toISOString();

/** 10 older videos at `median` views (2% likes), so the channel median stays `median` with a few newer ones added. */
function base(ch: FakeChannel, median: number) {
  return Array.from({ length: 10 }, (_, i) => fakeVideo(ch, hoursBefore(48 + i * 24), { views: median, likes: median / 50 }));
}

/** A newer video on `ch` with `views` views and a normal like rate. */
const hit = (ch: FakeChannel, views: number, extra: Partial<FakeVideo> = {}) =>
  fakeVideo(ch, hoursBefore(10), { views, likes: Math.round(views / 50), ...extra });

async function setup(channels: FakeChannel[], videos: FakeVideo[], opts: { env?: Record<string, string> } = {}) {
  const h = await startTestApp({ now: NOW, mine: OWN, fixtures: fakeYouTube(channels, videos), env: { ...TEST_ENV, ...opts.env } });
  for (const c of channels) await h.send('POST', '/api/channels', { input: c.id });
  return h;
}

/** The text of every Telegram message sent so far. */
const sent = (h: Awaited<ReturnType<typeof setup>>) => (h.telegram as { text: string }[]).map((m) => m.text);
const titles = (h: Awaited<ReturnType<typeof setup>>) => sent(h).map((t) => t.split('\n')[1]);

test('a video at 3x its channel median with 1,000+ views is alerted; below either line, or a likely ad, is not', async (t) => {
  const a = fakeChannel(1, '@a');
  const b = fakeChannel(2, '@b');
  const vids = [
    ...base(a, 1_000), ...base(b, 300),
    hit(a, 3_000, { title: 'three x' }),
    hit(a, 2_900, { title: 'two point nine x' }),
    hit(b, 999, { title: '999 views' }),
    hit(b, 1_000, { title: '1,000 views' }),
    hit(a, 50_000, { title: 'paid', likes: 10 }),
  ];
  const h = await setup([a, b], vids);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.deepEqual(titles(h).sort(), ['1,000 views', 'three x']);
});

test('an alert gives score, my channel, title, channel, views, VPH and the YouTube link, to the configured chat', async (t) => {
  const a = fakeChannel(1, '@a', 'Nate Herk');
  const v = hit(a, 5_000, { title: 'Claude agents for everyone' }); // 10 h old: 500 VPH
  const h = await setup([a], [...base(a, 1_000), v]);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.deepEqual(h.telegram, [{
    chat_id: TEST_ENV.TELEGRAM_CHAT_ID,
    text: `Outlier 5.0x, for @own\nClaude agents for everyone\nNate Herk\n5,000 views · 500 VPH\nhttps://www.youtube.com/watch?v=${v.id}`,
  }]);
  assert.ok(h.calls.some((c) => c.url === `https://api.telegram.org/bot${TEST_ENV.TELEGRAM_BOT_TOKEN}/sendMessage`));
});

test('at most 5 alerts a Pacific day, strongest first; the rest are dropped, never sent later', async (t) => {
  const a = fakeChannel(1, '@a');
  // One channel per breakout, so each is compared with ordinary videos only.
  const channels = [a, ...Array.from({ length: 6 }, (_, i) => fakeChannel(i + 2, '@ch' + i))];
  const hits = [3, 9, 4, 8, 5, 7, 6].map((x, i) => hit(channels[i], x * 1_000, { title: `${x}x` }));
  const vids = [...channels.flatMap((c) => base(c, 1_000)), ...hits];
  const h = await setup(channels, vids);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.deepEqual(titles(h), ['9x', '8x', '7x', '6x', '5x']);

  // Later the same day: a new breakout, but today's 5 are used up.
  vids.push(hit(a, 10_000, { title: 'late 10x' }));
  h.clock.advance(HOUR);
  await h.app.jobs.run('hourly');
  assert.equal(sent(h).length, 5);

  // Next Pacific day: only a fresh breakout comes; 4x, 3x and "late 10x" were dropped for good.
  vids.push(hit(a, 3_500, { title: 'next day 3.5x' }));
  h.clock.set('2026-12-19T09:00:00Z'); // 01:00 Pacific, Dec 19
  await h.app.jobs.run('hourly');
  assert.deepEqual(titles(h).slice(5), ['next day 3.5x']);
});

test('a video is alerted only once, even when it keeps growing', async (t) => {
  const a = fakeChannel(1, '@a');
  const v = hit(a, 4_000, { title: 'grower' });
  const h = await setup([a], [...base(a, 1_000), v]);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  v.views = 40_000;
  v.likes = 800;
  for (const day of ['2026-12-18T21:00:00Z', '2026-12-19T21:00:00Z']) {
    h.clock.set(day);
    await h.app.jobs.run('hourly');
  }
  h.clock.set('2027-01-19T21:00:00Z');
  assert.equal((await h.app.jobs.run('daily')).status, 'ok');
  assert.equal((await h.app.jobs.run('hourly')).status, 'ok');
  assert.deepEqual(titles(h), ['grower']);
});

test('one quota warning per Pacific day once today\'s units pass 8,000', async (t) => {
  const h = await setup([], []);
  t.after(h.close);
  await h.app.quota.charge(7_997); // each hourly run adds 3 for the Most Viewed charts
  await h.app.jobs.run('hourly');
  assert.equal(sent(h).length, 0); // at the level, not past it
  await h.app.quota.charge(1);
  await h.app.jobs.run('hourly');
  await h.app.quota.charge(500);
  await h.app.jobs.run('hourly');
  assert.equal(sent(h).length, 1);
  assert.match(sent(h)[0], /quota warning: 8,004 of 10,000 YouTube units used today/);
  h.clock.set('2026-12-19T09:00:00Z'); // next Pacific day
  await h.app.quota.charge(9_000);
  await h.app.jobs.run('hourly');
  assert.equal(sent(h).length, 2);
});

test('the warning level can be set with QUOTA_WARN_UNITS in .env', async (t) => {
  const h = await setup([], [], { env: { QUOTA_WARN_UNITS: '500' } });
  t.after(h.close);
  await h.app.quota.charge(501);
  await h.app.jobs.run('hourly');
  assert.equal(sent(h).length, 1);
  for (const bad of ['0', '10001', '8k']) {
    await assert.rejects(startTestApp({ env: { ...TEST_ENV, QUOTA_WARN_UNITS: bad } }), /QUOTA_WARN_UNITS/);
  }
});

test('a failed Telegram send is logged in the job run, the rest of the job still runs, and it is retried next run', async (t) => {
  const a = fakeChannel(1, '@a');
  const v = hit(a, 4_000, { title: 'breakout' });
  const yt = fakeYouTube([a], [...base(a, 1_000), v]);
  let telegramDown = true;
  const h = await startTestApp({
    now: NOW, mine: OWN,
    fixtures: (url, init) => url.hostname === 'api.telegram.org'
      ? (telegramDown ? Response.json({ ok: false, description: 'Bad Gateway' }, { status: 502 }) : undefined)
      : yt(url, init),
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: a.id });
  await h.app.quota.charge(9_000);
  const run = await h.app.jobs.run('hourly');
  assert.equal(run.status, 'error');
  assert.match(run.detail ?? '', /Telegram alert for "breakout": .*Bad Gateway/);
  assert.match(run.detail ?? '', /Telegram quota warning: .*Bad Gateway/);
  assert.doesNotMatch(run.detail ?? '', new RegExp(TEST_ENV.TELEGRAM_BOT_TOKEN)); // the log never shows the token
  assert.equal((await h.get(`/api/videos/${v.id}`)).status, 200); // uploads were still stored
  telegramDown = false;
  h.clock.advance(HOUR);
  assert.equal((await h.app.jobs.run('hourly')).status, 'ok');
  const texts = sent(h);
  // The harness records every attempt: 2 failed, the "job failed" message (also failed), then the same 2 resent.
  assert.equal(texts.length, 5);
  assert.match(texts[2], /hourly job failed/);
  assert.match(texts[3], /breakout/);
  assert.match(texts[4], /quota warning/);
});

test('when the quota is used up, the job still sends the warning', async (t) => {
  const a = fakeChannel(1, '@a');
  const h = await setup([a], [fakeVideo(a, hoursBefore(3))]);
  t.after(h.close);
  await h.app.quota.charge(10_000 - (await h.app.quota.status()).used);
  const run = await h.app.jobs.run('hourly');
  assert.match(run.detail ?? '', /quota used up/);
  assert.equal(sent(h).length, 2);
  assert.match(sent(h)[0], /10,000 of 10,000/);
  assert.match(sent(h)[1], /hourly job failed.*quota used up/);
});

test('when Telegram can\'t be reached, the job log says so without the bot token', async (t) => {
  const a = fakeChannel(1, '@a');
  const yt = fakeYouTube([a], [...base(a, 1_000), hit(a, 4_000)]);
  const h = await startTestApp({
    now: NOW, mine: OWN,
    fixtures: (url, init) => {
      if (url.hostname === 'api.telegram.org') throw new TypeError(`fetch failed for ${url.href}`); // some runtimes put the URL in
      return yt(url, init);
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: a.id });
  const run = await h.app.jobs.run('hourly');
  assert.match(run.detail ?? '', /can't reach Telegram/);
  assert.doesNotMatch(run.detail ?? '', new RegExp(TEST_ENV.TELEGRAM_BOT_TOKEN));
});
