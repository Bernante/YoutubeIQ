import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { OWN, startTestApp } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const HOUR = 3_600_000;
const NOW = '2026-12-18T12:00:00Z';
const hoursBefore = (h: number) => new Date(Date.parse(NOW) - h * HOUR).toISOString();

async function setup(channels: FakeChannel[], videos: FakeVideo[]) {
  const h = await startTestApp({ now: NOW, mine: OWN, fixtures: fakeYouTube([...channels, OWN], videos) });
  for (const c of channels) await h.send('POST', '/api/channels', { input: c.id });
  return h;
}

test('the hourly job stores new uploads with views, length, Short flag and a first VPH', async (t) => {
  const nate = fakeChannel(1, '@nateherk');
  const long = fakeVideo(nate, hoursBefore(10), { title: 'Claude agents', views: 5_000, likes: 300, comments: 40, durationSec: 754 });
  const short = fakeVideo(nate, hoursBefore(4), { views: 2_000, durationSec: 59 });
  const h = await setup([nate], [long, short]);
  t.after(h.close);

  const run = await h.app.jobs.run('hourly');
  assert.equal(run.status, 'ok');

  const { body } = await h.get('/api/videos?sort=views');
  assert.deepEqual(body.videos.map((v: any) => [v.id, v.title, v.views, v.likes, v.comments, v.durationSec, v.isShort, v.vph]), [
    [long.id, 'Claude agents', 5_000, 300, 40, 754, false, 500], // 5,000 views / 10 h since publish
    [short.id, short.title, 2_000, 0, 0, 59, true, 500], // 2,000 / 4 h
  ]);
  assert.equal(body.videos[0].channelTitle, nate.title);
  assert.equal(body.videos[0].publishedAt, long.publishedAt);
});

/** Snapshot count per video id, read through the API. */
async function snapshotCounts(h: Awaited<ReturnType<typeof setup>>, ids: string[]) {
  const out: number[] = [];
  for (const id of ids) out.push((await h.get(`/api/videos/${id}`)).body.snapshots.length);
  return out;
}

test('views are checked by age: under 7 days hourly, 7-30 days every 6 h, older daily', async (t) => {
  const ch = fakeChannel(1, '@a');
  const fresh = fakeVideo(ch, hoursBefore(2 * 24));
  const mid = fakeVideo(ch, hoursBefore(10 * 24));
  const old = fakeVideo(ch, hoursBefore(40 * 24));
  const h = await setup([ch], [fresh, mid, old]);
  t.after(h.close);
  for (let i = 0; i <= 24; i++) {
    await h.app.jobs.run('hourly');
    h.clock.advance(HOUR + (i % 2 ? 40_000 : -40_000)); // scheduler runs drift a little either way
  }
  // 25 runs over 24 h: first sight + 24 hourly / 4 six-hourly / 1 daily checks.
  assert.deepEqual(await snapshotCounts(h, [fresh.id, mid.id, old.id]), [25, 5, 2]);
});

test('after a gap (laptop off) each due video is checked once, not once per missed hour', async (t) => {
  const ch = fakeChannel(1, '@a');
  const fresh = fakeVideo(ch, hoursBefore(24));
  const old = fakeVideo(ch, hoursBefore(40 * 24));
  const h = await setup([ch], [fresh, old]);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  h.clock.advance(30 * HOUR);
  await h.app.jobs.run('hourly');
  assert.deepEqual(await snapshotCounts(h, [fresh.id, old.id]), [2, 2]);
});

test('VPH uses the two latest checks once a video has two', async (t) => {
  const ch = fakeChannel(1, '@a');
  const v = fakeVideo(ch, hoursBefore(5), { views: 1_000 });
  const h = await setup([ch], [v]);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  v.views = 3_000;
  h.clock.advance(2 * HOUR);
  await h.app.jobs.run('hourly');
  const { body } = await h.get(`/api/videos/${v.id}`);
  assert.equal(body.vph, 1_000); // 2,000 more views in 2 h
  assert.deepEqual(body.snapshots.map((s: any) => s.views), [1_000, 3_000]);
});

test('Shorts are videos of 3 minutes or less', async (t) => {
  const ch = fakeChannel(1, '@a');
  const vids = [180, 181].map((durationSec) => fakeVideo(ch, hoursBefore(3), { durationSec }));
  const h = await setup([ch], vids);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  const shorts = await Promise.all(vids.map(async (v) => (await h.get(`/api/videos/${v.id}`)).body.isShort));
  assert.deepEqual(shorts, [true, false]);
});

test('a scheduled premiere is skipped until it is published', async (t) => {
  const ch = fakeChannel(1, '@a');
  const premiere = fakeVideo(ch, hoursBefore(-5), { upcoming: true });
  const h = await setup([ch], [premiere]);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.equal((await h.get(`/api/videos/${premiere.id}`)).status, 404);
});

test('each run is logged with the units it spent', async (t) => {
  const a = fakeChannel(1, '@a');
  const b = fakeChannel(2, '@b');
  const h = await setup([a, b], [fakeVideo(a, hoursBefore(3)), fakeVideo(b, hoursBefore(3))]);
  t.after(h.close);
  const before = (await h.get('/api/quota')).body.used;
  const hourly = await h.app.jobs.run('hourly');
  const daily = await h.app.jobs.run('daily');
  // Hourly: 2 uploads lists + 2 videos.list + 3 popular charts. Daily: 1 batched channels.list for both channels, 2 to look for topics in my own channel's titles, and 1 for its comments.
  assert.deepEqual([hourly.status, hourly.units, daily.status, daily.units], ['ok', 7, 'ok', 4]);
  assert.equal((await h.get('/api/quota')).body.used - before, 11);
  const { body } = await h.get('/api/jobs');
  assert.deepEqual(body.runs.map((r: any) => [r.name, r.status, r.units]), [['daily', 'ok', 4], ['hourly', 'ok', 7]]);
  assert.ok(body.runs.every((r: any) => r.startedAt && r.finishedAt));
});

test('a second run of the same job while one is going is skipped', async (t) => {
  const ch = fakeChannel(1, '@a');
  const yt = fakeYouTube([ch], [fakeVideo(ch, hoursBefore(3))]);
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  let hold = false;
  const h = await startTestApp({ now: NOW, fixtures: async (url, init) => { if (hold) await gate; return yt(url, init); } });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: ch.id });
  hold = true;
  const first = h.app.jobs.run('hourly');
  const second = await h.app.jobs.run('hourly');
  release();
  assert.equal(second.status, 'skipped');
  assert.equal((await first).status, 'ok');
  assert.equal((await h.app.jobs.run('hourly')).status, 'ok'); // the lock is released afterwards
});

test('one channel failing does not stop the others; the run says which failed', async (t) => {
  const a = fakeChannel(1, '@a', 'Broken channel');
  const b = fakeChannel(2, '@b');
  const vb = fakeVideo(b, hoursBefore(3));
  const yt = fakeYouTube([a, b], [vb]);
  const h = await startTestApp({
    now: NOW,
    fixtures: (url, init) => url.searchParams.get('playlistId') === 'UU' + a.id.slice(2)
      ? Response.json({ error: { message: 'playlistNotFound' } }, { status: 404 })
      : yt(url, init),
  });
  t.after(h.close);
  for (const c of [a, b]) await h.send('POST', '/api/channels', { input: c.id });
  const run = await h.app.jobs.run('hourly');
  assert.equal(run.status, 'error');
  assert.match(run.detail ?? '', /Broken channel: .*playlistNotFound/);
  assert.equal((await h.get(`/api/videos/${vb.id}`)).status, 200);
});

test('removing a channel deletes its videos and their checks', async (t) => {
  const ch = fakeChannel(1, '@a');
  const v = fakeVideo(ch, hoursBefore(3));
  const h = await setup([ch], [v]);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  await h.send('DELETE', `/api/channels/${ch.id}`);
  assert.equal((await h.get(`/api/videos/${v.id}`)).status, 404);
  assert.deepEqual((await h.get('/api/videos')).body.videos, []);
});

test('top videos sort by views or by VPH and can be limited to one channel', async (t) => {
  const a = fakeChannel(1, '@a', 'Alpha');
  const b = fakeChannel(2, '@b', 'Beta');
  const big = fakeVideo(a, hoursBefore(100), { views: 10_000 }); // 100 VPH
  const fast = fakeVideo(b, hoursBefore(2), { views: 4_000 }); // 2,000 VPH
  const h = await setup([a, b], [big, fast]);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  const ids = async (q: string) => (await h.get('/api/videos' + q)).body.videos.map((v: any) => v.id);
  assert.deepEqual(await ids('?sort=views'), [big.id, fast.id]);
  assert.deepEqual(await ids('?sort=vph'), [fast.id, big.id]);
  assert.deepEqual(await ids(`?sort=vph&channel=${a.id}`), [big.id]);
  assert.equal((await h.get('/api/videos?sort=likes')).status, 400);
  assert.equal((await h.get('/api/videos?days=month')).status, 400);
});

test('a channel\'s tags export as CSV, most used first, safe to open in a spreadsheet', async (t) => {
  const ch = fakeChannel(1, '@nateherk');
  const h = await setup([ch], [
    fakeVideo(ch, hoursBefore(3), { tags: ['claude', 'ai agents', '=HYPERLINK("x")'] }),
    fakeVideo(ch, hoursBefore(5), { tags: ['claude', 'say "hi"'] }),
  ]);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  const res = await h.raw(`/api/channels/${ch.id}/tags.csv`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /text\/csv/);
  assert.match(res.headers.get('content-disposition') ?? '', /attachment; filename="nateherk-tags\.csv"/);
  assert.equal(await res.text(), '﻿' + [
    '"tag","videos"',
    '"claude","2"',
    `"'=HYPERLINK(""x"")","1"`,
    '"ai agents","1"',
    '"say ""hi""","1"',
    '',
  ].join('\r\n'));
  assert.equal((await h.raw('/api/channels/UCnope/tags.csv')).status, 404);
});

test('a run killed by Task Scheduler (40 min limit) does not block the next hour\'s run', async (t) => {
  const ch = fakeChannel(1, '@a');
  const yt = fakeYouTube([ch], [fakeVideo(ch, hoursBefore(3))]);
  let hang = false;
  let hung!: () => void;
  const stuck = new Promise<void>((r) => { hung = r; });
  const h = await startTestApp({
    now: NOW,
    fixtures: (url, init) => {
      if (!hang) return yt(url, init);
      hang = false;
      hung();
      return new Promise(() => {});
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: ch.id });
  hang = true;
  void h.app.jobs.run('hourly'); // never finishes, like a killed process that never released its lock
  await stuck; // that run holds the lock and waits on YouTube forever
  h.clock.advance(HOUR + 5 * 60_000); // the next scheduled run, 65 min later
  assert.equal((await h.app.jobs.run('hourly')).status, 'ok');
  const { body } = await h.get('/api/jobs');
  assert.deepEqual(body.runs.map((r: any) => r.status), ['ok', 'error']);
  assert.match(body.runs[1].detail, /did not finish/);
});

test('a live stream (duration 0) is not counted as a Short', async (t) => {
  const ch = fakeChannel(1, '@a');
  const live = fakeVideo(ch, hoursBefore(1), { durationSec: 0 });
  const h = await setup([ch], [live]);
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.equal((await h.get(`/api/videos/${live.id}`)).body.isShort, false);
});

test('a job that starts failing, or fails in a new way, sends one Telegram message with the job name and first error line', async (t) => {
  const a = fakeChannel(1, '@a', 'Broken channel');
  const b = fakeChannel(2, '@b', 'Also broken');
  const yt = fakeYouTube([a, b], []);
  let error = 'playlistNotFound';
  const h = await startTestApp({
    now: NOW,
    fixtures: (url, init) => url.searchParams.has('playlistId')
      ? Response.json({ error: { message: error } }, { status: 404 })
      : yt(url, init),
  });
  t.after(h.close);
  for (const c of [a, b]) await h.send('POST', '/api/channels', { input: c.id });
  const before = h.telegram.length;

  const run = await h.app.jobs.run('hourly');
  assert.equal(run.status, 'error');
  const sent = h.telegram.slice(before) as { text: string }[];
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /hourly/);
  assert.match(sent[0].text, /Broken channel: .*playlistNotFound/);
  assert.doesNotMatch(sent[0].text, /Also broken/);

  // Still failing an hour later (e.g. quota used up until the daily reset): no second message.
  h.clock.advance(HOUR);
  assert.equal((await h.app.jobs.run('hourly')).status, 'error');
  assert.equal(h.telegram.length - before, 1);

  // A different failure is news: one more message.
  error = 'backendError';
  h.clock.advance(HOUR);
  assert.equal((await h.app.jobs.run('hourly')).status, 'error');
  const all = h.telegram.slice(before) as { text: string }[];
  assert.equal(all.length, 2);
  assert.match(all[1].text, /hourly job failed.*backendError/);
});

test('a job that ends ok sends no failure message', async (t) => {
  const h = await startTestApp({ now: NOW, fixtures: fakeYouTube([]) });
  t.after(h.close);
  assert.equal((await h.app.jobs.run('hourly')).status, 'ok');
  assert.equal(h.telegram.length, 0);
});

test('a run that was killed or crashed is reported once, when the next run finds it', async (t) => {
  const ch = fakeChannel(1, '@a');
  const yt = fakeYouTube([ch], [fakeVideo(ch, hoursBefore(3))]);
  let hang = false;
  let hung!: () => void;
  const stuck = new Promise<void>((r) => { hung = r; });
  const h = await startTestApp({
    now: NOW,
    fixtures: (url, init) => {
      if (!hang) return yt(url, init);
      hang = false;
      hung();
      return new Promise(() => {});
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: ch.id });
  hang = true;
  void h.app.jobs.run('hourly'); // never finishes, like a run GitHub stopped at its time limit
  await stuck;
  h.clock.advance(HOUR + 5 * 60_000);
  assert.equal((await h.app.jobs.run('hourly')).status, 'ok');
  const texts = (h.telegram as { text: string }[]).map((m) => m.text);
  assert.equal(texts.length, 1);
  assert.match(texts[0], /hourly job.*did not finish/);
});

test('the job runner no longer offers a backup job: backups are a GitHub workflow now', () => {
  const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/job.ts', 'backup'], { encoding: 'utf8' });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /Usage: node server\/job\.ts hourly\|daily\|for-you/);
});
